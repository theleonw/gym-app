import { motion } from 'motion/react';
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
  const frac = timer.totalMs > 0 ? Math.max(0, Math.min(1, left / timer.totalMs)) : 0;
  const R = 30;
  const C = 2 * Math.PI * R;
  const ending = left <= 5000 && !paused;
  return (
    <motion.div
      initial={{ y: 120 }}
      animate={{ y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      className="safe-bottom glass fixed inset-x-0 bottom-0 z-30 rounded-t-3xl border-t border-accent/30 shadow-[0_-12px_40px_-12px_rgb(255_106_43/0.35)]"
    >
      <div className="mx-auto flex max-w-xl items-center gap-2 px-3 py-3">
        <button type="button" onClick={() => adjustRest(-15)} className="pressable h-14 w-14 rounded-2xl bg-surface-2 text-base font-bold">
          −15
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center">
          <motion.div className="relative h-[76px] w-[76px]" animate={ending ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={ending ? { duration: 1, repeat: Infinity } : {}}>
            <svg width="76" height="76" viewBox="0 0 72 72" className="-rotate-90">
              <defs>
                <linearGradient id="rest-ember" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#ffb23f" />
                  <stop offset="1" stopColor="#ff3d2e" />
                </linearGradient>
              </defs>
              <circle cx="36" cy="36" r={R} fill="none" stroke="#24242d" strokeWidth="5" />
              <circle
                cx="36"
                cy="36"
                r={R}
                fill="none"
                stroke={paused ? '#9a9aa6' : 'url(#rest-ember)'}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - frac)}
                style={{ transition: 'stroke-dashoffset 250ms linear' }}
              />
            </svg>
            <span className={`tabular absolute inset-0 flex items-center justify-center text-xl font-black ${paused ? 'text-muted' : ending ? 'text-accent' : 'text-text'}`}>{formatClock(left)}</span>
          </motion.div>
          <p className="mt-1 w-full truncate text-center text-[11px] text-muted">{paused ? 'En pausa' : timer.label}</p>
        </div>
        <button type="button" onClick={() => adjustRest(15)} className="pressable h-14 w-14 rounded-2xl bg-surface-2 text-base font-bold">
          +15
        </button>
        <button type="button" aria-label={paused ? 'Reanudar' : 'Pausar'} onClick={toggleRestPause} className="pressable flex h-14 w-12 items-center justify-center rounded-2xl bg-surface-2">
          <Icon name={paused ? 'play' : 'pause'} />
        </button>
        <button type="button" aria-label="Saltar descanso" onClick={skipRest} className="pressable flex h-14 w-12 items-center justify-center rounded-2xl bg-ember text-black">
          <Icon name="skip" />
        </button>
      </div>
    </motion.div>
  );
}
