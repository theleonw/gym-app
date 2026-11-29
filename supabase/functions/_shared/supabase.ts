import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { HttpError } from './http.ts';

const url = () => Deno.env.get('SUPABASE_URL') ?? '';

/** Cliente con el JWT del usuario: respeta RLS. */
export function userClient(req: Request): SupabaseClient {
  const auth = req.headers.get('Authorization') ?? '';
  return createClient(url(), Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Cliente service_role: solo para escribir auditoría de IA y caché de media. */
export function adminClient(): SupabaseClient {
  return createClient(url(), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(sb: SupabaseClient): Promise<User> {
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) throw new HttpError(401, 'not_authenticated', 'Inicia sesión de nuevo.');
  return data.user;
}

/** Verifica cuota/plan con la misma función que usa la BD (RPC con el JWT del usuario). */
export async function assertFeature(sb: SupabaseClient, feature: string): Promise<void> {
  const { error } = await sb.rpc('assert_feature_available', { p_feature: feature });
  if (error) {
    if (/feature_(limit_reached|disabled)/.test(error.message)) {
      throw new HttpError(402, error.message.match(/feature_[a-z_]+:[a-z_]+/)?.[0] ?? 'feature_disabled', error.message);
    }
    throw new HttpError(500, 'entitlement_check_failed', error.message);
  }
}
