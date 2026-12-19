-- Run after original calendar migration and new migration, inside one local transaction.
SET LOCAL ROLE authenticated;
DO $$ DECLARE plan_id uuid; t timestamptz:=now()+interval '3 days'; BEGIN
 PERFORM set_config('request.jwt.claim.sub',current_setting('gw.plan_admin_uid'),true);
 INSERT INTO public.gw_pinterest_plans(gumroad_product_id,gumroad_product_name,destination_url,title,description,board_name,destination,scheduled_at)
 VALUES('local-synthetic==','Local synthetic','https://example.gumroad.com/l/test','Private test','Test caption','Test board','gumroad',t) RETURNING id INTO plan_id;
 IF (SELECT product_id FROM public.gw_pinterest_plans WHERE id=plan_id) IS NOT NULL THEN RAISE EXCEPTION 'Unexpected local product'; END IF;
 BEGIN
  INSERT INTO public.gw_pinterest_plans(gumroad_product_id,gumroad_product_name,destination_url,title,description,board_name,destination,scheduled_at)
  VALUES('local-synthetic==','Local synthetic','https://example.gumroad.com/l/test','Duplicate','Test','Test','gumroad',t);
  RAISE EXCEPTION 'Duplicate allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.gw_pinterest_plans(gumroad_product_id,gumroad_product_name,destination_url,title,description,board_name,destination,scheduled_at)
  VALUES('invalid','Invalid','https://evil.test/l/test','Invalid','Test','Test','gumroad',t);
  RAISE EXCEPTION 'Invalid URL allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 IF EXISTS(SELECT 1 FROM public.gw_pinterest_plans WHERE id=plan_id) THEN RAISE EXCEPTION 'Non-admin read'; END IF;
 BEGIN
  INSERT INTO public.gw_pinterest_plans(gumroad_product_id,gumroad_product_name,destination_url,title,description,board_name,destination,scheduled_at)
  VALUES('unauth','Unauthorized','https://example.gumroad.com/l/test','Unauthorized','Test','Test','gumroad',t);
  RAISE EXCEPTION 'Non-admin insert allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',current_setting('gw.plan_admin_uid'),true);
 UPDATE public.gw_pinterest_plans SET status='cancelled' WHERE id=plan_id;
 IF (SELECT status FROM public.gw_pinterest_plans WHERE id=plan_id) IS DISTINCT FROM 'cancelled' THEN RAISE EXCEPTION 'Cancel failed'; END IF;
END $$;
RESET ROLE;
SELECT 'PASS: independent Gumroad plan, URL constraint, duplicate denial, admin-only, cancellation' AS result;
ROLLBACK;
