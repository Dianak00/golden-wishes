-- LOCAL ONLY. Append to a copy of the migration with its final COMMIT removed.
DO $$
DECLARE uid uuid; pid uuid:=gen_random_uuid();
BEGIN
 SELECT user_id INTO uid FROM public.admin_users LIMIT 1;
 IF uid IS NULL THEN RAISE EXCEPTION 'Local test requires a seeded administrator'; END IF;
 PERFORM set_config('request.jwt.claim.sub',uid::text,true);
 PERFORM set_config('gw.plan_admin_uid',uid::text,true);
 PERFORM set_config('gw.plan_product_id',pid::text,true);
 INSERT INTO public.products(id,title,slug,description,category,audience,product_type,access_type,price)
 VALUES(pid,'LOCAL PLAN TEST','local-plan-'||pid,'Synthetic fixture','New Year','Everyone','GIF','free',0);
END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE pid uuid:=current_setting('gw.plan_product_id')::uuid; plan_id uuid; t timestamptz:=now()+interval '2 days'; BEGIN
 INSERT INTO public.gw_pinterest_plans(product_id,title,description,board_name,destination,scheduled_at)
 VALUES(pid,'Local test pin','A draft caption','New Year','website',t) RETURNING id INTO plan_id;
 PERFORM set_config('gw.test_plan_id',plan_id::text,true);
 BEGIN
  INSERT INTO public.gw_pinterest_plans(product_id,title,description,board_name,destination,scheduled_at)
  VALUES(pid,'Duplicate','A draft caption','New Year','website',t);
  RAISE EXCEPTION 'Expected duplicate denial was missing';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  UPDATE public.gw_pinterest_plans SET status='published' WHERE id=plan_id;
  RAISE EXCEPTION 'Expected publication denial was missing';
 EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 IF EXISTS (SELECT 1 FROM public.gw_pinterest_plans WHERE id=plan_id) THEN RAISE EXCEPTION 'Non-admin can read plan'; END IF;
 BEGIN
  INSERT INTO public.gw_pinterest_plans(product_id,title,description,board_name,destination,scheduled_at)
  VALUES(pid,'Unauthorized','Unauthorized','New Year','website',t+interval '1 hour');
  RAISE EXCEPTION 'Expected non-admin denial was missing';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',current_setting('gw.plan_admin_uid'),true);
 UPDATE public.gw_pinterest_plans SET status='cancelled' WHERE id=plan_id;
 IF (SELECT status FROM public.gw_pinterest_plans WHERE id=plan_id) IS DISTINCT FROM 'cancelled' THEN RAISE EXCEPTION 'Cancel failed'; END IF;
 UPDATE public.gw_pinterest_plans SET status='planned' WHERE id=plan_id;
 IF FOUND THEN RAISE EXCEPTION 'Cancelled plans must not be reactivated'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_table_privilege('public.gw_pinterest_plans','SELECT') OR has_any_column_privilege('public.gw_pinterest_plans','INSERT') OR has_any_column_privilege('public.gw_pinterest_plans','UPDATE')
 THEN RAISE EXCEPTION 'Anonymous plan privileges'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT status FROM public.products WHERE id=current_setting('gw.plan_product_id')::uuid) IS DISTINCT FROM 'draft'
 THEN RAISE EXCEPTION 'Planning modified product status'; END IF;
END $$;
SELECT 'PASS: private plan creation, duplicate rejection, cancellation, no publication' AS result;
ROLLBACK;
