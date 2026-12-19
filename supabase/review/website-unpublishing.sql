-- REVIEW ONLY. Install after website-publishing.sql. Does not withdraw any product on install.
BEGIN;
ALTER TABLE public.publications DROP CONSTRAINT publications_status_check;
ALTER TABLE public.publications ADD CONSTRAINT publications_status_check
 CHECK (status IN ('pending','scheduled','publishing','published','failed','unpublished'));
ALTER TABLE public.publications ADD COLUMN unpublished_at timestamptz;
ALTER TABLE public.publications ADD COLUMN unpublished_by uuid REFERENCES auth.users(id);

CREATE FUNCTION gw_publish_private.unpublish_free(p_product_id uuid, p_expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 p public.products%ROWTYPE;
 affected integer;
BEGIN
 IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'Administrator authorization required';
 END IF;
 SELECT * INTO p FROM public.products WHERE id=p_product_id FOR UPDATE;
 IF NOT FOUND OR p.status IS DISTINCT FROM 'published' OR p.updated_at IS DISTINCT FROM p_expected_updated_at THEN
  RAISE EXCEPTION 'Published product changed; reload before withdrawing';
 END IF;
 IF p.access_type IS DISTINCT FROM 'free' OR p.product_type NOT IN ('GIF','MP4') THEN
  RAISE EXCEPTION 'Only free website greetings can be withdrawn here';
 END IF;
 -- Future external channel workflows must also lock the product before changing publication state.
 IF EXISTS (SELECT 1 FROM public.publications WHERE product_id=p.id
  AND platform <> 'golden_wishes' AND status IS DISTINCT FROM 'unpublished' AND status IS DISTINCT FROM 'failed') THEN
  RAISE EXCEPTION 'Resolve external channel publications before withdrawing this greeting';
 END IF;
 UPDATE public.publications SET status='unpublished', unpublished_at=clock_timestamp(), unpublished_by=auth.uid()
 WHERE product_id=p.id AND platform='golden_wishes' AND status='published';
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected <> 1 THEN RAISE EXCEPTION 'Expected exactly one active website publication'; END IF;
 DELETE FROM public.gw_public_cards WHERE product_id=p.id;
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected <> 1 THEN RAISE EXCEPTION 'Expected exactly one public card'; END IF;
 UPDATE public.products SET status='draft' WHERE id=p.id;
 RETURN jsonb_build_object('status','draft','product_id',p.id);
END;
$$;
REVOKE ALL ON FUNCTION gw_publish_private.unpublish_free(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION gw_publish_private.unpublish_free(uuid,timestamptz) TO authenticated;
CREATE FUNCTION public.gw_unpublish_free(p_product_id uuid,p_expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
 SELECT gw_publish_private.unpublish_free(p_product_id,p_expected_updated_at);
$$;
REVOKE ALL ON FUNCTION public.gw_unpublish_free(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.gw_unpublish_free(uuid,timestamptz) TO authenticated;
COMMIT;
