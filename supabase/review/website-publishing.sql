-- REVIEW ONLY: website publishing v1. Free GIF/MP4, exactly one asset per required role.
-- Apply as one transaction after local test and owner approval. No existing draft is published by installing this.
BEGIN;
CREATE SCHEMA gw_publish_private;
REVOKE ALL ON SCHEMA gw_publish_private FROM PUBLIC;
GRANT USAGE ON SCHEMA gw_publish_private TO authenticated;

CREATE TABLE public.gw_public_cards (
 product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE RESTRICT,
 slug text NOT NULL UNIQUE,
 title text NOT NULL,
 description text NOT NULL,
 category text NOT NULL,
 audience text NOT NULL,
 format text NOT NULL CHECK (format IN ('GIF','MP4')),
 cover_path text NOT NULL,
 preview_path text NOT NULL,
 preview_type text NOT NULL,
 file_path text NOT NULL,
 file_name text NOT NULL,
 published_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gw_public_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gw_public_cards FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.gw_public_cards TO anon, authenticated;
CREATE POLICY gw_public_catalog_read ON public.gw_public_cards FOR SELECT TO anon, authenticated USING (true);
-- Only exact files explicitly released into the public catalog become readable.
-- Bucket stays private; no public uploads, updates, or deletes are granted.
CREATE POLICY gw_published_free_file_read ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'private-products' AND EXISTS (
 SELECT 1 FROM public.gw_public_cards c
 WHERE storage.objects.name IN (c.cover_path,c.preview_path,c.file_path)
));

CREATE FUNCTION gw_publish_private.publish_free(
 p_product_id uuid, p_expected_updated_at timestamptz, p_expected_assets jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 p public.products%ROWTYPE;
 a public.assets%ROWTYPE;
 snapshot jsonb;
 approval uuid;
 cover public.assets%ROWTYPE;
 preview public.assets%ROWTYPE;
 product_file public.assets%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM TRUE THEN
  RAISE EXCEPTION 'Administrator authorization required';
 END IF;
 SELECT * INTO p FROM public.products WHERE id=p_product_id FOR UPDATE;
 IF NOT FOUND OR p.status IS DISTINCT FROM 'draft' OR p.updated_at IS DISTINCT FROM p_expected_updated_at THEN
  RAISE EXCEPTION 'Draft changed; reload before publishing';
 END IF;
 IF p.access_type IS DISTINCT FROM 'free' OR p.price IS DISTINCT FROM 0
    OR p.product_type NOT IN ('GIF','MP4')
    OR coalesce(btrim(p.title),'')='' OR coalesce(btrim(p.slug),'')=''
    OR coalesce(btrim(p.description),'')='' OR coalesce(btrim(p.category),'')=''
    OR coalesce(btrim(p.audience),'')='' THEN
  RAISE EXCEPTION 'Only complete free GIF/MP4 products can be published in this release';
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',id,'storage_path',storage_path,'file_name',file_name,'file_type',file_type,
  'file_size',file_size,'asset_role',asset_role) ORDER BY id),'[]'::jsonb)
 INTO snapshot FROM public.assets WHERE product_id=p.id;
 IF snapshot IS DISTINCT FROM p_expected_assets THEN RAISE EXCEPTION 'Assets changed; reload before publishing'; END IF;
 IF jsonb_array_length(snapshot) <> 3 OR EXISTS (
  SELECT 1 FROM public.asset_storage_cleanup WHERE product_id=p.id AND state='pending'
 ) OR EXISTS (
  SELECT 1 FROM storage.objects o WHERE o.bucket_id='private-products'
  AND o.name LIKE p.id::text||'/%'
  AND NOT EXISTS (SELECT 1 FROM public.assets b WHERE b.product_id=p.id AND b.storage_path=o.name)
 ) THEN RAISE EXCEPTION 'Exactly three linked assets and zero pending cleanups are required'; END IF;
 SELECT * INTO STRICT cover FROM public.assets WHERE product_id=p.id AND asset_role='cover';
 SELECT * INTO STRICT preview FROM public.assets WHERE product_id=p.id AND asset_role='preview';
 SELECT * INTO STRICT product_file FROM public.assets WHERE product_id=p.id AND asset_role='product';
 FOR a IN SELECT * FROM public.assets WHERE product_id=p.id LOOP
  IF public.asset_association_allowed(p.id,a.asset_role,a.storage_path,a.file_type,a.file_size) IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Asset metadata, ownership or Storage validation failed';
  END IF;
 END LOOP;
 INSERT INTO public.approvals(product_id,approved_by,decision,product_snapshot)
 VALUES(p.id,auth.uid(),'approved',jsonb_build_object('product',to_jsonb(p),'assets',snapshot))
 RETURNING id INTO approval;
 INSERT INTO public.gw_public_cards(product_id,slug,title,description,category,audience,format,cover_path,preview_path,preview_type,file_path,file_name)
 VALUES(p.id,p.slug,p.title,p.description,p.category,p.audience,p.product_type,cover.storage_path,preview.storage_path,preview.file_type,product_file.storage_path,product_file.file_name);
 INSERT INTO public.publications(product_id,approval_id,platform,status,external_id,published_at)
 VALUES(p.id,approval,'golden_wishes','published',p.id::text,now());
 UPDATE public.products SET status='published' WHERE id=p.id;
 RETURN jsonb_build_object('status','published','product_id',p.id);
END;
$$;
REVOKE ALL ON FUNCTION gw_publish_private.publish_free(uuid,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION gw_publish_private.publish_free(uuid,timestamptz,jsonb) TO authenticated;
CREATE FUNCTION public.gw_publish_free(p_product_id uuid,p_expected_updated_at timestamptz,p_expected_assets jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
 SELECT gw_publish_private.publish_free(p_product_id,p_expected_updated_at,p_expected_assets);
$$;
REVOKE ALL ON FUNCTION public.gw_publish_free(uuid,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.gw_publish_free(uuid,timestamptz,jsonb) TO authenticated;
COMMIT;
