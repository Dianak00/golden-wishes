SET LOCAL ROLE authenticated;
DO $$ DECLARE t timestamptz:=now()+interval '5 days'; BEGIN
 PERFORM set_config('request.jwt.claim.sub',current_setting('gw.plan_admin_uid'),true);
 INSERT INTO public.gw_pinterest_plans(gumroad_product_id,gumroad_product_name,destination_url,pin_image_url,title,description,board_name,destination,scheduled_at)
 VALUES ('batch-one','One','https://example.gumroad.com/l/test','https://public-files.gumroad.com/cover','One','Test','Board','gumroad',t),
 ('batch-two','Two','https://example.gumroad.com/l/test',null,'Two','Test','Board','gumroad',t+interval '1 day');
 IF (SELECT count(*) FROM public.gw_pinterest_plans WHERE gumroad_product_id IN ('batch-one','batch-two'))<>2 THEN RAISE EXCEPTION 'Batch insert failed'; END IF;
 BEGIN
 INSERT INTO public.gw_pinterest_plans(gumroad_product_id,gumroad_product_name,destination_url,pin_image_url,title,description,board_name,destination,scheduled_at)
 VALUES ('bad-image','Bad','https://example.gumroad.com/l/test','https://public-files.gumroad.com/cover?token=secret','Bad','Test','Board','gumroad',t);
 RAISE EXCEPTION 'Unsafe image accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
SELECT 'PASS: private batch, public cover reference, signed URL rejected' AS result;
ROLLBACK;
