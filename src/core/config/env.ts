import { z } from 'zod';

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const envSchema = z.object({
  VITE_SUPABASE_URL: z
    .url({ message: 'VITE_SUPABASE_URL debe ser una URL válida (https://<ref>.supabase.co)' })
    .refine((u) => u.startsWith('https://') || u.startsWith('http://localhost') || u.startsWith('http://127.0.0.1'), {
      message: 'VITE_SUPABASE_URL debe usar https',
    }),
  VITE_SUPABASE_ANON_KEY: z
    .string({ message: 'Falta VITE_SUPABASE_ANON_KEY' })
    .min(20, 'VITE_SUPABASE_ANON_KEY parece incompleta'),
  VITE_APP_ENV: z.preprocess(emptyToUndefined, z.enum(['development', 'staging', 'production']).default('development')),
  VITE_EXERCISE_PROVIDER: z.preprocess(emptyToUndefined, z.enum(['wger', 'exercisedb']).default('wger')),
  VITE_AI_PROVIDER: z.preprocess(emptyToUndefined, z.enum(['anthropic', 'gemini']).default('anthropic')),
  VITE_SENTRY_DSN: z.preprocess(emptyToUndefined, z.url().optional()),
  VITE_APP_VERSION: z.preprocess(emptyToUndefined, z.string().default('0.0.0-dev')),
  VITE_BUILD_SHA: z.preprocess(emptyToUndefined, z.string().default('local')),
});

export type AppEnv = z.infer<typeof envSchema>;

export type EnvResult = { ok: true; env: AppEnv } | { ok: false; issues: string[] };

export function parseEnv(raw: Record<string, unknown>): EnvResult {
  const result = envSchema.safeParse(raw);
  if (result.success) return { ok: true, env: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`),
  };
}

/** Resultado de validar las variables incrustadas en el build. */
export const envResult: EnvResult = parseEnv(import.meta.env as unknown as Record<string, unknown>);

/** Acceso tipado. Lanza si el build se hizo sin variables válidas (la UI lo evita mostrando ConfigErrorScreen). */
export function getEnv(): AppEnv {
  if (!envResult.ok) {
    throw new Error(`Configuración inválida:\n${envResult.issues.join('\n')}`);
  }
  return envResult.env;
}
