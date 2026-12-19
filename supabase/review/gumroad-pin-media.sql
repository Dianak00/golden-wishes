-- Private plan cover reference only. No files uploaded or posted.
BEGIN;
ALTER TABLE public.gw_pinterest_plans ADD COLUMN pin_image_url text,
 ADD CONSTRAINT gw_pin_image_check CHECK (
 pin_image_url IS NULL OR (gumroad_product_id IS NOT NULL AND char_length(pin_image_url)<=1000
 AND pin_image_url ~ '^https://public-files\.gumroad\.com/[A-Za-z0-9_./-]+$'
 AND position('..' in pin_image_url)=0));
GRANT INSERT (pin_image_url) ON public.gw_pinterest_plans TO authenticated;
COMMIT;
