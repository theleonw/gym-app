import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { getEnv } from '@/core/config/env';
import { haptics } from '@/native/haptics';
import { isOnline, onConnectivityChange } from '@/native/network';
import { ensureNotificationPermission, scheduleRestFinished, type PermissionState } from '@/native/notifications';
import { platform } from '@/native/platform';

type Health = { ok: boolean; latencyMs: number; detail: string };

async function checkSupabase(): Promise<Health> {
  const env = getEnv();
  const started = performance.now();
  try {
    const res = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: env.VITE_SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(8000),
    });
    return {
      ok: res.ok,
      latencyMs: Math.round(performance.now() - started),
      detail: res.ok ? 'Conectado' : `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      detail: err instanceof Error ? err.message : 'Error de red',
    };
  }
}

function Row({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'ok' | 'bad' }) {
  const color = tone === 'ok' ? 'text-success' : tone === 'bad' ? 'text-danger' : 'text-text';
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-3 last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className={`tabular text-right font-medium break-all ${color}`}>{value}</span>
    </div>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-touch w-full rounded-2xl bg-surface-2 px-4 text-lg font-semibold active:scale-[0.98] active:bg-border"
    >
      {children}
    </button>
  );
}

/**
 * Pantalla de diagnóstico: confirma en el teléfono que el APK quedó bien configurado
 * (variables, conexión a Supabase, notificaciones, vibración). Queda en Ajustes → Diagnóstico.
 */
export function DiagnosticsPage() {
  const env = getEnv();
  const [online, setOnline] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const health = useQuery({ queryKey: ['diagnostics', 'supabase'], queryFn: checkSupabase, retry: 0 });

  useEffect(() => {
    void isOnline().then(setOnline);
    return onConnectivityChange(setOnline);
  }, []);

  const testRestTimer = async () => {
    const state = await ensureNotificationPermission();
    setPermission(state);
    if (state !== 'granted') {
      setMessage('Permiso de notificaciones denegado. Actívalo en Ajustes de Android → Apps → Gym Recomp.');
      return;
    }
    await scheduleRestFinished(new Date(Date.now() + 5000), 'Prueba de temporizador');
    setMessage('Notificación programada en 5 s. Puedes bloquear la pantalla para probarla.');
  };

  return (
    <main className="safe-top safe-bottom mx-auto flex min-h-full max-w-lg flex-col gap-6 p-5">
      <header>
        <h1 className="text-3xl font-bold">Diagnóstico</h1>
        <p className="text-muted">Gym Recomp v{env.VITE_APP_VERSION} · {env.VITE_BUILD_SHA.slice(0, 7)}</p>
      </header>

      <section className="rounded-2xl bg-surface px-4">
        <Row label="Plataforma" value={platform()} />
        <Row label="Entorno" value={env.VITE_APP_ENV} />
        <Row label="Conexión" value={online === null ? '…' : online ? 'En línea' : 'Sin conexión'} tone={online ? 'ok' : 'bad'} />
        <Row
          label="Supabase"
          value={health.isPending ? 'Comprobando…' : `${health.data?.detail ?? 'Error'} (${health.data?.latencyMs ?? 0} ms)`}
          tone={health.isPending ? 'default' : health.data?.ok ? 'ok' : 'bad'}
        />
        <Row label="Proveedor IA" value={env.VITE_AI_PROVIDER} />
        <Row label="Catálogo ejercicios" value={env.VITE_EXERCISE_PROVIDER} />
        <Row
          label="Notificaciones"
          value={permission ?? 'Sin comprobar'}
          tone={permission === 'granted' ? 'ok' : permission === 'denied' ? 'bad' : 'default'}
        />
      </section>

      <section className="flex flex-col gap-3">
        <ActionButton onClick={() => void health.refetch()}>Reintentar conexión</ActionButton>
        <ActionButton onClick={() => void haptics.restFinished()}>Probar vibración</ActionButton>
        <ActionButton onClick={() => void testRestTimer()}>Probar aviso de descanso (5 s)</ActionButton>
      </section>

      {message && <p className="rounded-2xl border border-border p-4 text-sm text-muted">{message}</p>}
    </main>
  );
}
