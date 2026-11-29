import { useEffect, useRef } from 'react';
import type { UserSettings } from '@/data/types';
import { formatClock, isActive, remainingMs } from '@/domain/timer/rest-timer';
import { haptics } from '@/native/haptics';
import { cancelRestFinished } from '@/native/notifications';
import { beep } from '@/native/sound';
import { useNow } from '@/shared/lib/useNow';
import { Icon } from '@/shared/ui';
import { useWorkout } from './store';

export function RestTimerBar({ settings }: { settings: UserSettings }) {
  const timer = useWorkout((s) => s.workout?.timer);
  const { adjustRest, toggleRestPause, skipRest } = useWorkout.getState();
  const active = !!timer && isActive(timer);
  const now = useNow(250, active);
  const fired = useRef<number | null>(null);
  const left = timer ? remainingMs(timer, now) : 0;
  const paused = !!timer && timer.endsAt === null && timer.pausedRemainingMs !== null;

  useEffect(() => {
    if (!timer?.endsAt) return;
    // En primer plano avisamos nosotros: se cancela la notificación programada para no duplicar.
    if (left <= 1500 && document.visibilityState === 'visible') void cancelRestFinished();
    if (left <= 0 && fired.current !== timer.endsAt) {
      fired.current = timer.endsAt;
      if (settings.timer_vibration_enabled) void haptics.restFinished();
      if (settings.timer_sound_enabled) beep();
      skipRest();
    }
  }, [left, timer, settings, skipRest]);

  if (!active || !timer) return null;
  const pct = timer.totalMs > 0 ? Math.max(0, Math.min(100, (left / timer.totalMs) * 100)) : 0;
  return (
    <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-accent/40 bg-surface">
      <div className="h-1.5 bg-surface-2">
        <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
      <div className="mx-auto flex max-w-xl items-center gap-2 px-3 py-3">
        <button type="button" onClick={() => adjustRest(-15)} className="h-14 w-16 rounded-2xl bg-surface-2 text-lg font-bold active:bg-border">
          −15
        </button>
        <div className="flex-1 text-center">
          <p className={`tabular text-4xl font-black ${paused ? 'text-muted' : 'text-accent'}`}>{formatClock(left)}</p>
          <p className="truncate text-xs text-muted">{paused ? 'En pausa' : `Descanso · ${timer.label}`}</p>
        </div>
        <button type="button" onClick={() => adjustRest(15)} className="h-14 w-16 rounded-2xl bg-surface-2 text-lg font-bold active:bg-border">
          +15
        </button>
        <button type="button" aria-label={paused ? 'Reanudar' : 'Pausar'} onClick={toggleRestPause} className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-2 active:bg-border">
          <Icon name={paused ? 'play' : 'pause'} />
        </button>
        <button type="button" aria-label="Saltar descanso" onClick={skipRest} className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-black active:bg-accent-strong">
          <Icon name="skip" />
        </button>
      </div>
    </div>
  );
}
