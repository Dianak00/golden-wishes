-- Private plans only. Existing website plans are preserved.
BEGIN;
ALTER TABLE public.gw_pinterest_plans
 ALTER COLUMN product_id DROP NOT NULL,
 ADD COLUMN gumroad_product_id text,
 ADD COLUMN gumroad_product_name text,
 ADD COLUMN destination_url text,
 ADD CONSTRAINT gw_pin_source_check CHECK (
  (product_id IS NOT NULL AND gumroad_product_id IS NULL AND gumroad_product_name IS NULL AND destination_url IS NULL)
  OR
  (product_id IS NULL AND gumroad_product_id IS NOT NULL AND gumroad_product_name IS NOT NULL AND destination_url IS NOT NULL
   AND destination='gumroad' AND char_length(btrim(gumroad_product_id)) BETWEEN 1 AND 200
   AND char_length(btrim(gumroad_product_name)) BETWEEN 1 AND 300 AND char_length(destination_url)<=1000
   AND destination_url ~ '^https://([a-zA-Z0-9-]+\.)*gumroad\.com/l/[a-zA-Z0-9_-]+/?$')
 );
CREATE UNIQUE INDEX gw_pin_gumroad_slot ON public.gw_pinterest_plans(created_by,gumroad_product_id,scheduled_at) WHERE status='planned' AND gumroad_product_id IS NOT NULL;
GRANT INSERT (gumroad_product_id,gumroad_product_name,destination_url) ON public.gw_pinterest_plans TO authenticated;
ALTER POLICY gw_pinterest_plans_create ON public.gw_pinterest_plans
 WITH CHECK (created_by=(SELECT auth.uid()) AND (SELECT public.is_admin()) IS TRUE AND status='planned' AND scheduled_at>now()
  AND ((product_id IS NULL AND gumroad_product_id IS NOT NULL AND destination='gumroad')
       OR EXISTS (SELECT 1 FROM public.products p WHERE p.id=product_id AND p.status IN ('draft','published'))));
COMMIT;
