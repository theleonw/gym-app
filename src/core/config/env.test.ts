import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = {
  VITE_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test',
};

describe('parseEnv', () => {
  it('acepta una configuración mínima y aplica defaults', () => {
    const r = parseEnv(valid);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.env.VITE_APP_ENV).toBe('development');
      expect(r.env.VITE_EXERCISE_PROVIDER).toBe('wger');
      expect(r.env.VITE_AI_PROVIDER).toBe('gemini');
      expect(r.env.VITE_SENTRY_DSN).toBeUndefined();
    }
  });

  it('trata strings vacíos como no definidos', () => {
    const r = parseEnv({ ...valid, VITE_APP_ENV: '', VITE_SENTRY_DSN: '  ' });
    expect(r.ok).toBe(true);
  });

  it('rechaza URL sin https y clave vacía con mensajes claros', () => {
    const r = parseEnv({ VITE_SUPABASE_URL: 'http://evil.example.com', VITE_SUPABASE_ANON_KEY: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues.some((i) => i.includes('VITE_SUPABASE_URL'))).toBe(true);
      expect(r.issues.some((i) => i.includes('VITE_SUPABASE_ANON_KEY'))).toBe(true);
    }
  });

  it('acepta VITE_SUPABASE_PUBLISHABLE_KEY (Lovable Cloud) como clave anon', () => {
    const r = parseEnv({ VITE_SUPABASE_URL: valid.VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: valid.VITE_SUPABASE_ANON_KEY });
    expect(r.ok).toBe(true);
  });

  it('rechaza valores de enum desconocidos', () => {
    const r = parseEnv({ ...valid, VITE_AI_PROVIDER: 'openai' });
    expect(r.ok).toBe(false);
  });
});
