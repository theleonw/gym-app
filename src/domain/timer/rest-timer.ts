/**
 * Estado del temporizador de descanso basado en marcas de tiempo absolutas.
 * No depende de setInterval para la cuenta: si Android congela el WebView en segundo plano,
 * al volver el tiempo restante es correcto.
 */
export interface RestTimerState {
  /** Epoch ms en que termina; null si no hay descanso activo. */
  endsAt: number | null;
  /** Si está en pausa, ms restantes congelados. */
  pausedRemainingMs: number | null;
  totalMs: number;
  label: string;
}

export const idleTimer: RestTimerState = { endsAt: null, pausedRemainingMs: null, totalMs: 0, label: '' };

export function startTimer(seconds: number, label: string, now = Date.now()): RestTimerState {
  const ms = Math.max(0, seconds) * 1000;
  return { endsAt: now + ms, pausedRemainingMs: null, totalMs: ms, label };
}

export function remainingMs(t: RestTimerState, now = Date.now()): number {
  if (t.pausedRemainingMs !== null) return t.pausedRemainingMs;
  if (t.endsAt === null) return 0;
  return Math.max(0, t.endsAt - now);
}

export const isActive = (t: RestTimerState): boolean => t.endsAt !== null || t.pausedRemainingMs !== null;

export function adjustTimer(t: RestTimerState, deltaSeconds: number, now = Date.now()): RestTimerState {
  const delta = deltaSeconds * 1000;
  if (t.pausedRemainingMs !== null) {
    const rem = Math.max(0, t.pausedRemainingMs + delta);
    return { ...t, pausedRemainingMs: rem, totalMs: Math.max(t.totalMs + delta, rem) };
  }
  if (t.endsAt === null) return t;
  const endsAt = Math.max(now, t.endsAt + delta);
  return { ...t, endsAt, totalMs: Math.max(1000, t.totalMs + delta) };
}

export function pauseTimer(t: RestTimerState, now = Date.now()): RestTimerState {
  if (t.endsAt === null) return t;
  return { ...t, endsAt: null, pausedRemainingMs: remainingMs(t, now) };
}

export function resumeTimer(t: RestTimerState, now = Date.now()): RestTimerState {
  if (t.pausedRemainingMs === null) return t;
  return { ...t, endsAt: now + t.pausedRemainingMs, pausedRemainingMs: null };
}

export const formatClock = (ms: number): string => {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

export const formatDuration = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
