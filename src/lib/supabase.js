import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'https://qgqtfagmcgrcefcfhwra.supabase.co',
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable__8qCCItarLtnoDrHY9YN9Q_wvW8Ehdo'
);
