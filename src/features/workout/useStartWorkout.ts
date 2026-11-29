import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useExerciseMap, useProfile } from '@/data/queries';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import { workoutsRepo } from '@/data/repositories/workouts.repo';
import type { ExerciseFull, RoutineDayFull, RoutineFull } from '@/data/types';
import { ensureNotificationPermission } from '@/native/notifications';
import { useToast } from '@/shared/ui';
import { defaultRx, itemsFromSession, rxFromDay, useWorkout } from './store';

/** Arranca un entreno (de un día de rutina o vacío) y abre el player. */
export function useStartWorkout() {
  const navigate = useNavigate();
  const toast = useToast();
  const map = useExerciseMap();
  const profile = useProfile();
  const start = useWorkout((s) => s.start);
  const active = useWorkout((s) => s.workout);
  const [starting, setStarting] = useState(false);

  async function run(opts: { routine?: RoutineFull; day?: RoutineDayFull; exercises?: ExerciseFull[]; name?: string; repeatSessionId?: string }) {
    if (active) {
      navigate('/workout');
      return;
    }
    const settings = profile.data?.settings;
    if (!settings) return;
    setStarting(true);
    try {
      void ensureNotificationPermission();
      const prev = opts.repeatSessionId ? await workoutsRepo.detail(opts.repeatSessionId) : null;
      const items = prev
        ? itemsFromSession(prev.exercises, map, settings)
        : opts.day
          ? rxFromDay(opts.day, map, settings)
          : (opts.exercises ?? []).map((e) => ({ exercise: e, rx: defaultRx(e, settings), routine_exercise_id: null, superset_group: null }));
      if (prev && items.length === 0) throw new Error('Ese entreno no tiene ejercicios para repetir.');
      const bw = await trackingRepo.latestWeight().catch(() => null);
      await start({
        name: opts.name ?? prev?.name ?? opts.day?.name ?? 'Entreno libre',
        routineId: opts.routine?.id ?? prev?.routine_id ?? null,
        dayId: opts.day?.id ?? prev?.routine_day_id ?? null,
        items,
        settings,
        bodyweightKg: bw,
      });
      navigate('/workout');
    } catch (err) {
      toast.error(err);
    } finally {
      setStarting(false);
    }
  }

  return { start: run, starting, ready: !!profile.data && map.size > 0 };
}
