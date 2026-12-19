-- Review only. Apply after asset-management-migration.sql and explicit approval.
-- Does not publish files or call any external platform.
BEGIN;
DO $guard$
BEGIN
  IF to_regclass('public.asset_storage_cleanup') IS NULL OR
     to_regprocedure('public.asset_association_allowed(uuid,text,text,text,bigint)') IS NULL THEN
    RAISE EXCEPTION 'Apply and verify the asset management migration first';
  END IF;
END $guard$;

CREATE SCHEMA IF NOT EXISTS gw_workflow_private;
REVOKE ALL ON SCHEMA gw_workflow_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA gw_workflow_private TO authenticated;

CREATE FUNCTION gw_workflow_private.review_draft(
  p_product_id uuid, p_expected_updated_at timestamptz,
  p_expected_assets jsonb, p_decision text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_product public.products%ROWTYPE;
  v_assets jsonb;
  v_snapshot jsonb;
  v_approval uuid;
  v_publication uuid;
  v_job uuid;
  v_asset public.assets%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Administrator permission required' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Invalid review decision';
  END IF;
  SELECT * INTO v_product FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND OR v_product.status <> 'draft'
     OR v_product.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Draft changed or was already reviewed; reload preview';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'storage_path',a.storage_path,'file_name',a.file_name,
    'file_type',a.file_type,'file_size',a.file_size,'asset_role',a.asset_role
  ) ORDER BY a.id),'[]'::jsonb) INTO v_assets
  FROM public.assets a WHERE a.product_id = p_product_id;
  IF v_assets IS DISTINCT FROM p_expected_assets THEN
    RAISE EXCEPTION 'Files changed; reload preview';
  END IF;
  IF p_decision = 'approved' THEN
    IF nullif(btrim(v_product.title),'') IS NULL
       OR nullif(btrim(v_product.slug),'') IS NULL
       OR nullif(btrim(v_product.currency),'') IS NULL
       OR NOT ((v_product.access_type = 'free' AND v_product.price = 0)
         OR (v_product.access_type = 'premium' AND v_product.price > 0)) THEN
      RAISE EXCEPTION 'Incomplete product or invalid price';
    END IF;
    IF jsonb_array_length(v_assets) <> 3 OR
       (SELECT count(DISTINCT a.asset_role) FROM public.assets a
        WHERE a.product_id = p_product_id AND a.asset_role IN ('cover','preview','product')) <> 3 THEN
      RAISE EXCEPTION 'Exactly one cover, preview and product file required';
    END IF;
    IF EXISTS (SELECT 1 FROM public.asset_storage_cleanup c
               WHERE c.product_id = p_product_id AND c.state = 'pending') THEN
      RAISE EXCEPTION 'Resolve pending file cleanup before approval';
    END IF;
    IF EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'private-products'
        AND o.name LIKE p_product_id::text || '/%'
        AND NOT EXISTS (SELECT 1 FROM public.assets a
            WHERE a.product_id = p_product_id AND a.storage_path = o.name)) THEN
      RAISE EXCEPTION 'Unassociated file exists; resolve before approval';
    END IF;
    FOR v_asset IN SELECT * FROM public.assets WHERE product_id = p_product_id LOOP
      IF public.asset_association_allowed(v_asset.product_id,v_asset.asset_role,
          v_asset.storage_path,v_asset.file_type,v_asset.file_size) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'File validation failed';
      END IF;
    END LOOP;
  END IF;
  v_snapshot := jsonb_build_object('product',to_jsonb(v_product),'assets',v_assets);
  INSERT INTO public.approvals(product_id,approved_by,decision,product_snapshot)
    VALUES(p_product_id,auth.uid(),p_decision,v_snapshot) RETURNING id INTO v_approval;
  UPDATE public.products SET status=p_decision, updated_at=now() WHERE id=p_product_id;
  IF p_decision = 'approved' THEN
    INSERT INTO public.publications(product_id,approval_id,platform,status)
      VALUES(p_product_id,v_approval,'golden_wishes','pending') RETURNING id INTO v_publication;
    INSERT INTO public.jobs(product_id,job_type,status,payload)
      VALUES(p_product_id,'publish_website','pending',
        jsonb_build_object('approval_id',v_approval,'publication_id',v_publication)) RETURNING id INTO v_job;
  END IF;
  RETURN jsonb_build_object('status',p_decision,'approval_id',v_approval,'job_id',v_job);
END $fn$;
REVOKE ALL ON FUNCTION gw_workflow_private.review_draft(uuid,timestamptz,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gw_workflow_private.review_draft(uuid,timestamptz,jsonb,text) TO authenticated;

CREATE FUNCTION public.gw_review_draft(
  p_product_id uuid, p_expected_updated_at timestamptz,
  p_expected_assets jsonb, p_decision text
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $fn$
  SELECT gw_workflow_private.review_draft(p_product_id,p_expected_updated_at,p_expected_assets,p_decision);
$fn$;
REVOKE ALL ON FUNCTION public.gw_review_draft(uuid,timestamptz,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gw_review_draft(uuid,timestamptz,jsonb,text) TO authenticated;
COMMIT;
