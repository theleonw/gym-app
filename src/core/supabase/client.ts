import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from '@/core/config/env';
import { persistentStorage } from '@/native/storage';

let client: SupabaseClient | null = null;

/**
 * Cliente único de Supabase. La sesión se guarda en almacenamiento nativo persistente
 * y se refresca sola. En el Bloque 3 se tipa con los tipos generados (Database).
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const env = getEnv();
  client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: {
      storage: persistentStorage,
      storageKey: 'gymrecomp.auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false, // en el APK no hay redirecciones OAuth por URL
      flowType: 'pkce',
    },
    global: {
      headers: { 'x-client-info': `gym-recomp/${env.VITE_APP_VERSION}` },
    },
  });
  return client;
}
