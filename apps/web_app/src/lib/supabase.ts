import { createClient } from '@supabase/supabase-js';

const envUrl = import.meta.env.VITE_SUPABASE_URL;
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabaseUrl =
  typeof envUrl === 'string' && envUrl.trim().length > 0
    ? envUrl.trim()
    : 'https://unconfigured.supabase.co';

const supabaseKey =
  typeof envKey === 'string' && envKey.trim().length > 0 ? envKey.trim() : 'unconfigured-anon-key';

if (supabaseUrl === 'https://unconfigured.supabase.co' || supabaseKey === 'unconfigured-anon-key') {
  console.warn(
    '[Supabase] VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not configured in environment variables.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey);
