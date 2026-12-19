-- REVIEW ONLY: private preparation calendar. Installing creates no plans, jobs or Pins.
BEGIN;
CREATE TABLE public.gw_pinterest_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100 AND char_length(title)<=100),
 description text NOT NULL CHECK (char_length(description)<=500),
 board_name text NOT NULL CHECK (char_length(btrim(board_name)) BETWEEN 1 AND 200 AND char_length(board_name)<=200),
 destination text NOT NULL CHECK (destination IN ('website','gumroad')),
 scheduled_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX gw_pinterest_plans_no_duplicate_slot ON public.gw_pinterest_plans(created_by,product_id,scheduled_at) WHERE status='planned';
CREATE INDEX gw_pinterest_plans_owner_time ON public.gw_pinterest_plans(created_by,scheduled_at);
ALTER TABLE public.gw_pinterest_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gw_pinterest_plans FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.gw_pinterest_plans TO authenticated;
GRANT INSERT (product_id,title,description,board_name,destination,scheduled_at) ON public.gw_pinterest_plans TO authenticated;
GRANT UPDATE (status) ON public.gw_pinterest_plans TO authenticated;
CREATE POLICY gw_pinterest_plans_read ON public.gw_pinterest_plans FOR SELECT TO authenticated
 USING (created_by=(SELECT auth.uid()) AND (SELECT public.is_admin()) IS TRUE);
CREATE POLICY gw_pinterest_plans_create ON public.gw_pinterest_plans FOR INSERT TO authenticated
 WITH CHECK (created_by=(SELECT auth.uid()) AND (SELECT public.is_admin()) IS TRUE AND status='planned'
 AND scheduled_at>now() AND EXISTS (SELECT 1 FROM public.products p WHERE p.id=product_id AND p.status IN ('draft','published')));
CREATE POLICY gw_pinterest_plans_cancel ON public.gw_pinterest_plans FOR UPDATE TO authenticated
 USING (created_by=(SELECT auth.uid()) AND (SELECT public.is_admin()) IS TRUE AND status='planned')
 WITH CHECK (created_by=(SELECT auth.uid()) AND (SELECT public.is_admin()) IS TRUE AND status='cancelled');
COMMIT;
