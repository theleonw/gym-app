import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExerciseFull, UserSettings } from '@/data/types';

vi.mock('@/data/repositories/workouts.repo', () => ({
  workoutsRepo: {
    lastPerformance: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, [{ exercise_id: id, session_id: 's0', performed_on: '2026-11-20', set_index: 0, set_type: 'working', weight_kg: 80, reps: 10, rir: 2, estimated_1rm: 106.7 }, { exercise_id: id, session_id: 's0', performed_on: '2026-11-20', set_index: 1, set_type: 'working', weight_kg: 80, reps: 10, rir: 2, estimated_1rm: 106.7 }]]))),
    bests: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, { exercise_id: id, best_weight_kg: 80, best_e1rm: 106.7, best_set_volume: 800, sessions_count: 3, last_performed: '2026-11-20' }]))),
    persistActive: vi.fn(async () => undefined),
    backupDraft: vi.fn(async () => undefined),
    syncSession: vi.fn(async () => undefined),
    syncExercise: vi.fn(async () => undefined),
    syncSet: vi.fn(async () => undefined),
    deleteSet: vi.fn(async () => undefined),
    deleteExercise: vi.fn(async () => undefined),
    finalize: vi.fn(async () => null),
    clearActive: vi.fn(async () => undefined),
    abandon: vi.fn(async () => undefined),
  },
}));
vi.mock('@/data/offline/db', () => ({ kvCache: { set: vi.fn(async () => undefined), get: vi.fn(async () => undefined) } }));
vi.mock('@/native/notifications', () => ({ scheduleRestFinished: vi.fn(async () => undefined), cancelRestFinished: vi.fn(async () => undefined) }));

const { useWorkout } = await import('./store');

const settings: UserSettings = {
  user_id: 'u',
  default_rest_seconds: 120,
  auto_start_rest_timer: true,
  timer_sound_enabled: true,
  timer_vibration_enabled: true,
  keep_screen_awake: true,
  weight_increment_kg: 2.5,
  daily_steps_goal: 10000,
  week_starts_on: 1,
  show_warmup_in_volume: false,
};

const bench: ExerciseFull = {
  id: 'ex-bench', owner_id: null, source: 'seed', slug: 'bench', name_es: 'Press de banca', name_en: null, movement_pattern: 'horizontal_push', mechanic: 'compound',
  is_unilateral: false, difficulty: 2, instructions: [], cues: [], common_mistakes: [], media_gif_url: null, media_image_url: null, media_video_url: null, thumbnail_url: null,
  default_rest_seconds: 150, is_archived: false, updated_at: '', muscles: [{ muscle_key: 'chest', role: 'primary' }], equipment: ['barbell', 'flat_bench'],
};

describe('workout store', () => {
  beforeEach(() => useWorkout.setState({ workout: null, hydrated: true }));

  it('prellena las series con la sugerencia de progresión y detecta PR en vivo', async () => {
    await useWorkout.getState().start({
      name: 'Pecho',
      routineId: null,
      dayId: null,
      items: [{ exercise: bench, rx: { target_sets: 2, warmup_sets: 1, rep_min: 6, rep_max: 10, target_rir: 2, rest_seconds: 150, notes: null }, routine_exercise_id: null, superset_group: null }],
      settings,
      bodyweightKg: 80,
    });
    const w = useWorkout.getState().workout!;
    const sets = w.exercises[0]!.sets;
    expect(sets).toHaveLength(3);
    expect(sets[0]!.set_type).toBe('warmup');
    // 2×10 @ 80 completó el rango → subir a 82.5 y volver a 6 reps.
    expect(sets[1]!.weight_kg).toBe(82.5);
    expect(sets[1]!.reps).toBe(6);

    const r = useWorkout.getState().toggleSet(0, sets[1]!.id, settings);
    expect(r?.prs).toContain('max_weight');
    const after = useWorkout.getState().workout!;
    expect(after.livePRs).toHaveLength(1);
    expect(after.timer.endsAt).not.toBeNull();

    useWorkout.getState().skipRest();
    expect(useWorkout.getState().workout!.timer.endsAt).toBeNull();
  });

  it('no completa una serie sin repeticiones y calcula el resumen local al terminar sin red', async () => {
    await useWorkout.getState().start({
      name: 'Pecho',
      routineId: null,
      dayId: null,
      items: [{ exercise: bench, rx: { target_sets: 1, warmup_sets: 0, rep_min: 6, rep_max: 10, target_rir: null, rest_seconds: 150, notes: null }, routine_exercise_id: null, superset_group: null }],
      settings: { ...settings, auto_start_rest_timer: false },
      bodyweightKg: null,
    });
    const set = useWorkout.getState().workout!.exercises[0]!.sets[0]!;
    useWorkout.getState().updateSet(0, set.id, { reps: 0 });
    expect(useWorkout.getState().toggleSet(0, set.id, settings)).toBeNull();
    useWorkout.getState().updateSet(0, set.id, { reps: 8, weight_kg: 80 });
    useWorkout.getState().toggleSet(0, set.id, { ...settings, auto_start_rest_timer: false });
    const summary = await useWorkout.getState().finish({ rpe: 8, notes: null });
    expect(summary.total_volume_kg).toBe(640);
    expect(summary.working_sets).toBe(1);
    expect(useWorkout.getState().workout).toBeNull();
  });

  it('superserie: alterna sin descanso y descansa al cerrar la ronda', async () => {
    const row: ExerciseFull = { ...bench, id: 'ex-row', slug: 'row', name_es: 'Remo' };
    const rx = { target_sets: 2, warmup_sets: 0, rep_min: 8, rep_max: 10, target_rir: null, rest_seconds: 90, notes: null };
    await useWorkout.getState().start({
      name: 'Torso',
      routineId: null,
      dayId: null,
      items: [
        { exercise: bench, rx, routine_exercise_id: null, superset_group: null },
        { exercise: row, rx, routine_exercise_id: null, superset_group: null },
      ],
      settings,
      bodyweightKg: null,
    });
    useWorkout.getState().toggleSupersetWithNext(0);
    let w = useWorkout.getState().workout!;
    expect(w.exercises[0]!.we.superset_group).toBe(1);
    expect(w.exercises[1]!.we.superset_group).toBe(1);

    useWorkout.getState().toggleSet(0, w.exercises[0]!.sets[0]!.id, settings);
    w = useWorkout.getState().workout!;
    expect(w.currentIndex).toBe(1);
    expect(w.timer.endsAt).toBeNull();

    useWorkout.getState().toggleSet(1, w.exercises[1]!.sets[0]!.id, settings);
    w = useWorkout.getState().workout!;
    expect(w.currentIndex).toBe(0);
    expect(w.timer.endsAt).not.toBeNull();
    expect(w.timer.label).toBe('Superserie');

    useWorkout.getState().toggleSupersetWithNext(0);
    w = useWorkout.getState().workout!;
    expect(w.exercises[0]!.we.superset_group).toBeNull();
    expect(w.exercises[1]!.we.superset_group).toBeNull();
  });
});
