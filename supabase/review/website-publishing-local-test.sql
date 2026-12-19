-- LOCAL ONLY. Append to migration after removing its final COMMIT.
-- Runs in the migration transaction; no data or schema survives ROLLBACK.
DO $$
DECLARE uid uuid; pid uuid := gen_random_uuid(); role_name text; mime text; ext text; path text;
BEGIN
 SELECT user_id INTO uid FROM public.admin_users LIMIT 1;
 IF uid IS NULL THEN RAISE EXCEPTION 'Local test requires a seeded administrator'; END IF;
 PERFORM set_config('request.jwt.claim.sub',uid::text,true);
 PERFORM set_config('gw.test_product_id',pid::text,true);
 INSERT INTO public.products(id,title,slug,description,category,audience,product_type,access_type,price)
 VALUES(pid,'LOCAL TEST','local-publish-'||pid,'Synthetic fixture','New Year','Everyone','GIF','free',0);
 FOREACH role_name IN ARRAY ARRAY['cover','preview','product'] LOOP
  mime := CASE WHEN role_name='product' THEN 'image/gif' ELSE 'image/png' END;
  ext := CASE WHEN role_name='product' THEN 'gif' ELSE 'png' END;
  path := pid::text||'/'||role_name||'/'||gen_random_uuid()::text||'.'||ext;
  INSERT INTO storage.objects(bucket_id,name,owner_id,metadata)
  VALUES('private-products',path,uid::text,jsonb_build_object('size',100,'contentLength',100,'mimetype',mime));
  INSERT INTO public.assets(product_id,file_name,file_type,storage_path,file_size,asset_role)
  VALUES(pid,'local-test.'||ext,mime,path,100,role_name);
 END LOOP;
END $$;

SET LOCAL ROLE anon;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.gw_public_cards WHERE product_id=current_setting('gw.test_product_id')::uuid)
 OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='private-products' AND name LIKE current_setting('gw.test_product_id')||'/%')
 OR has_function_privilege('public.gw_publish_free(uuid,timestamptz,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous access before publication'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$
DECLARE pid uuid:=current_setting('gw.test_product_id')::uuid; t timestamptz; a jsonb; r jsonb;
BEGIN
 SELECT updated_at INTO t FROM public.products WHERE id=pid;
 SELECT jsonb_agg(jsonb_build_object('id',id,'storage_path',storage_path,'file_name',file_name,'file_type',file_type,'file_size',file_size,'asset_role',asset_role) ORDER BY id)
 INTO a FROM public.assets WHERE product_id=pid;
 BEGIN
  PERFORM public.gw_publish_free(pid,t,'[]'::jsonb);
  RAISE EXCEPTION 'Expected stale asset rejection did not occur';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE 'Assets changed%' THEN RAISE; END IF;
 END;
 r := public.gw_publish_free(pid,t,a);
 IF r->>'status' IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'Publish failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.gw_public_cards WHERE product_id=current_setting('gw.test_product_id')::uuid)<>1
 OR (SELECT count(*) FROM storage.objects WHERE bucket_id='private-products' AND name LIKE current_setting('gw.test_product_id')||'/%')<>3
 THEN RAISE EXCEPTION 'Published free files not visible'; END IF;
END $$;
RESET ROLE;
SELECT 'PASS: local SQL publication, stale snapshot rejection and anonymous boundaries' AS result;
ROLLBACK;
