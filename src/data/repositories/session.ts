import { AppError } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';

let cachedUserId: string | null = null;

/** ID del usuario autenticado (de la sesión local: funciona sin conexión). */
export async function requireUserId(): Promise<string> {
  if (cachedUserId) return cachedUserId;
  const { data } = await getSupabase().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new AppError('unauthenticated', 'Inicia sesión para continuar.');
  cachedUserId = id;
  return id;
}

export function resetUserIdCache(): void {
  cachedUserId = null;
}
