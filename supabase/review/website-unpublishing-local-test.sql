-- LOCAL ONLY. Run website-publishing.sql, website-unpublishing.sql and the original local
-- publication test in one transaction (strip each standalone BEGIN/COMMIT and test's final ROLLBACK).
-- Append this file after the original publication test and end with ROLLBACK.
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_function_privilege('public.gw_unpublish_free(uuid,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous can execute withdrawal'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE pid uuid:=current_setting('gw.test_product_id')::uuid; t timestamptz; r jsonb; admin_uid text:=current_setting('request.jwt.claim.sub');
BEGIN
 SELECT updated_at INTO t FROM public.products WHERE id=pid;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN
  PERFORM public.gw_unpublish_free(pid,t);
  RAISE EXCEPTION 'Expected non-admin rejection missing';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE 'Administrator authorization required%' THEN RAISE; END IF;
 END;
 PERFORM set_config('request.jwt.claim.sub',admin_uid,true);
 BEGIN
  PERFORM public.gw_unpublish_free(pid,t-interval '1 day');
  RAISE EXCEPTION 'Expected stale timestamp rejection missing';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE 'Published product changed%' THEN RAISE; END IF;
 END;
 r:=public.gw_unpublish_free(pid,t);
 IF r->>'status' IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Withdrawal failed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE pid uuid:=current_setting('gw.test_product_id')::uuid; BEGIN
 IF (SELECT status FROM public.products WHERE id=pid) IS DISTINCT FROM 'draft'
 OR (SELECT count(*) FROM public.assets WHERE product_id=pid)<>3
 OR (SELECT count(*) FROM storage.objects WHERE bucket_id='private-products' AND name LIKE pid::text||'/%')<>3
 OR (SELECT count(*) FROM public.publications WHERE product_id=pid AND platform='golden_wishes' AND status='unpublished' AND unpublished_at IS NOT NULL AND unpublished_by IS NOT NULL)<>1
 OR (SELECT count(*) FROM public.approvals WHERE product_id=pid)<>1
 THEN RAISE EXCEPTION 'Withdrawal did not preserve files and history'; END IF;
END $$;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.gw_public_cards WHERE product_id=current_setting('gw.test_product_id')::uuid)
 OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='private-products' AND name LIKE current_setting('gw.test_product_id')||'/%')
 THEN RAISE EXCEPTION 'Anonymous access remained after withdrawal'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE pid uuid:=current_setting('gw.test_product_id')::uuid; t timestamptz; a jsonb; r jsonb;
BEGIN
 SELECT updated_at INTO t FROM public.products WHERE id=pid;
 SELECT jsonb_agg(jsonb_build_object('id',id,'storage_path',storage_path,'file_name',file_name,'file_type',file_type,'file_size',file_size,'asset_role',asset_role) ORDER BY id)
 INTO a FROM public.assets WHERE product_id=pid;
 r:=public.gw_publish_free(pid,t,a);
 IF r->>'status' IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'Republish failed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE pid uuid:=current_setting('gw.test_product_id')::uuid; BEGIN
 IF (SELECT count(*) FROM public.publications WHERE product_id=pid AND platform='golden_wishes' AND status='published')<>1
 OR (SELECT count(*) FROM public.publications WHERE product_id=pid AND platform='golden_wishes' AND status='unpublished')<>1
 THEN RAISE EXCEPTION 'Republish did not preserve history'; END IF;
END $$;
SELECT 'PASS: withdrawal, anonymous denial, preserved assets and history, republish' AS result;
ROLLBACK;
