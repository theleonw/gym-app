import { create } from 'zustand';
import type { ExerciseFull, RoutineDayFull, SessionSummary, UserSettings, WorkoutExercise, WorkoutSet } from '@/data/types';
import { kvCache } from '@/data/offline/db';
import { workoutsRepo } from '@/data/repositories/workouts.repo';
import { detectLivePRs, estimate1RM, round, sessionTotals, setVolume, type SetType } from '@/domain/metrics/metrics';
import { defaultIncrement, suggestProgression } from '@/domain/progression/progression';
import { adjustTimer, idleTimer, pauseTimer, resumeTimer, startTimer, isActive } from '@/domain/timer/rest-timer';
import { cancelRestFinished, scheduleRestFinished } from '@/native/notifications';
import { localDate } from '@/shared/lib/dates';
import { uuid } from '@/shared/lib/format';
import type { ActiveExercise, ActiveWorkout, PlayerExerciseInfo, Prescription } from './model';

const nowIso = () => new Date().toISOString();

export interface StartItem {
  exercise: ExerciseFull;
  rx: Prescription;
  routine_exercise_id: string | null;
  superset_group: number | null;
}

export interface StartInput {
  name: string;
  routineId: string | null;
  dayId: string | null;
  items: StartItem[];
  settings: UserSettings;
  bodyweightKg: number | null;
}

export function infoFrom(e: ExerciseFull): PlayerExerciseInfo {
  return {
    id: e.id,
    name_es: e.name_es,
    thumbnail_url: e.thumbnail_url,
    media_gif_url: e.media_gif_url,
    media_image_url: e.media_image_url,
    equipment: e.equipment,
    primary_muscles: e.muscles.filter((m) => m.role === 'primary').map((m) => m.muscle_key),
    cues: e.cues,
  };
}

export function rxFromDay(day: RoutineDayFull, map: Map<string, ExerciseFull>, settings: UserSettings): StartItem[] {
  return day.exercises
    .map((re) => {
      const exercise = map.get(re.exercise_id);
      if (!exercise) return null;
      const item: StartItem = {
        exercise,
        routine_exercise_id: re.id,
        superset_group: re.superset_group,
        rx: {
          target_sets: re.target_sets,
          warmup_sets: re.warmup_sets,
          rep_min: re.rep_min,
          rep_max: re.rep_max,
          target_rir: re.target_rir,
          rest_seconds: re.rest_seconds || exercise.default_rest_seconds || settings.default_rest_seconds,
          notes: re.notes,
        },
      };
      return item;
    })
    .filter((x): x is StartItem => x !== null);
}

export const defaultRx = (e: ExerciseFull, settings: UserSettings): Prescription => ({
  target_sets: 3,
  warmup_sets: 0,
  rep_min: e.mechanic === 'compound' ? 6 : 10,
  rep_max: e.mechanic === 'compound' ? 10 : 15,
  target_rir: 2,
  rest_seconds: e.default_rest_seconds ?? settings.default_rest_seconds,
  notes: null,
});

/** Reconstruye la prescripción a partir de un entreno ya hecho ("repetir último entreno"). */
export function itemsFromSession(
  exercises: { exercise_id: string; superset_group: number | null; rest_seconds: number | null; sets: { set_type: SetType; reps: number }[] }[],
  map: Map<string, ExerciseFull>,
  settings: UserSettings,
): StartItem[] {
  const out: StartItem[] = [];
  for (const we of exercises) {
    const exercise = map.get(we.exercise_id);
    if (!exercise) continue;
    const working = we.sets.filter((x) => x.set_type !== 'warmup');
    const reps = working.map((x) => x.reps).filter((r) => r > 0);
    const base = defaultRx(exercise, settings);
    const rep_min = reps.length ? Math.min(...reps) : base.rep_min;
    out.push({
      exercise,
      routine_exercise_id: null,
      superset_group: we.superset_group,
      rx: {
        ...base,
        target_sets: Math.max(1, Math.min(12, working.length || base.target_sets)),
        warmup_sets: Math.min(6, we.sets.length - working.length),
        rep_min,
        rep_max: Math.max(rep_min, reps.length ? Math.max(...reps) : base.rep_max),
        rest_seconds: we.rest_seconds ?? base.rest_seconds,
      },
    });
  }
  return out;
}

function makeSet(we: WorkoutExercise, index: number, type: SetType, weight: number, reps: number, rx: Prescription): WorkoutSet {
  return {
    id: uuid(),
    workout_exercise_id: we.id,
    session_id: we.session_id,
    exercise_id: we.exercise_id,
    set_index: index,
    set_type: type,
    weight_kg: weight,
    reps,
    rir: null,
    target_rep_min: type === 'warmup' ? null : rx.rep_min,
    target_rep_max: type === 'warmup' ? null : rx.rep_max,
    is_completed: false,
    completed_at: null,
    rest_seconds_taken: null,
    client_updated_at: nowIso(),
  };
}

/** Series iniciales prellenadas con la sugerencia de sobrecarga progresiva. */
function initialSets(we: WorkoutExercise, ex: ActiveExercise['info'], rx: Prescription, last: ActiveExercise['last'], increment: number): WorkoutSet[] {
  const suggestion = suggestProgression(last, rx, { increment_kg: defaultIncrement(ex.equipment, increment) });
  const work = suggestion.weight_kg ?? 0;
  const sets: WorkoutSet[] = [];
  let i = 0;
  for (let w = 0; w < rx.warmup_sets; w++) {
    const pct = rx.warmup_sets === 1 ? 0.6 : 0.4 + (0.4 * w) / Math.max(1, rx.warmup_sets - 1);
    sets.push(makeSet(we, i++, 'warmup', work > 0 ? round(Math.round((work * pct) / 2.5) * 2.5, 2) : 0, w === 0 ? 10 : 6, rx));
  }
  for (let s = 0; s < rx.target_sets; s++) {
    sets.push(makeSet(we, i++, 'working', work, suggestion.reps[s] ?? rx.rep_max, rx));
  }
  return sets;
}

/** Las lecturas de historial nunca deben bloquear el gym: si tardan, se sigue sin ellas. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

let backupTimer: ReturnType<typeof setTimeout> | null = null;
function persist(w: ActiveWorkout | null) {
  if (!w) return;
  void workoutsRepo.persistActive(w);
  if (backupTimer) return;
  backupTimer = setTimeout(() => {
    backupTimer = null;
    const cur = useWorkout.getState().workout;
    if (cur) void workoutsRepo.backupDraft(cur);
  }, 20_000);
}

interface WorkoutState {
  workout: ActiveWorkout | null;
  hydrated: boolean;
  hydrate(): Promise<void>;
  start(input: StartInput): Promise<void>;
  setCurrent(i: number): void;
  updateSet(exIdx: number, setId: string, patch: Partial<Pick<WorkoutSet, 'weight_kg' | 'reps' | 'rir' | 'set_type'>>): void;
  toggleSet(exIdx: number, setId: string, settings: UserSettings): { prs: string[] } | null;
  addSet(exIdx: number): void;
  removeSet(exIdx: number, setId: string): void;
  addExercise(e: ExerciseFull, settings: UserSettings): Promise<void>;
  toggleSupersetWithNext(exIdx: number): void;
  removeExercise(exIdx: number): void;
  swapExercise(exIdx: number, e: ExerciseFull): Promise<void>;
  setExerciseNote(exIdx: number, note: string): void;
  startRest(seconds: number, label: string, sound: boolean): void;
  adjustRest(delta: number): void;
  toggleRestPause(): void;
  skipRest(): void;
  togglePause(): void;
  setSessionNotes(notes: string): void;
  finish(opts: { rpe: number | null; notes: string | null }): Promise<SessionSummary>;
  discard(): Promise<void>;
}

function mutateExercise(w: ActiveWorkout, exIdx: number, fn: (ex: ActiveExercise) => ActiveExercise): ActiveWorkout {
  return { ...w, exercises: w.exercises.map((ex, i) => (i === exIdx ? fn(ex) : ex)) };
}

/** Resumen calculado en el dispositivo (cuando no hay red al terminar). */
export function localSummary(w: ActiveWorkout, endedAt: string): SessionSummary {
  const all = w.exercises.flatMap((e) => e.sets);
  const totals = sessionTotals(all);
  const pausedNow = w.pausedAt ? Math.round((Date.now() - w.pausedAt) / 1000) : 0;
  const duration = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(w.session.started_at)) / 1000) - w.session.paused_seconds - pausedNow);
  return {
    session_id: w.session.id,
    name: w.session.name,
    local_date: w.session.local_date,
    started_at: w.session.started_at,
    ended_at: endedAt,
    duration_seconds: duration,
    total_volume_kg: totals.volumeKg,
    total_sets: totals.completedSets,
    working_sets: totals.workingSets,
    pr_count: w.livePRs.length,
    exercises: w.exercises
      .map((e) => {
        const done = e.sets.filter((s) => s.is_completed && s.set_type !== 'warmup');
        return {
          exercise_id: e.info.id,
          name_es: e.info.name_es,
          sets_completed: done.length,
          volume_kg: round(done.reduce((a, s) => a + setVolume(s), 0), 1),
          top_weight_kg: done.length ? Math.max(...done.map((s) => s.weight_kg)) : null,
          best_e1rm: done.reduce<number | null>((a, s) => {
            const v = s.reps <= 12 ? estimate1RM(s.weight_kg, s.reps) : null;
            return v !== null && (a === null || v > a) ? v : a;
          }, null),
        };
      })
      .filter((e) => e.sets_completed > 0),
    personal_records: w.livePRs.flatMap((p) =>
      p.kinds.map((k) => ({
        exercise_id: p.exercise_id,
        name_es: p.name_es,
        record_type: k as SessionSummary['personal_records'][number]['record_type'],
        value: k === 'max_weight' ? p.weight_kg : k === 'max_e1rm' ? (estimate1RM(p.weight_kg, p.reps) ?? 0) : p.weight_kg * p.reps,
        previous_value: null,
        weight_kg: p.weight_kg,
        reps: p.reps,
      })),
    ),
  };
}

export const useWorkout = create<WorkoutState>((set, get) => {
  const commit = (w: ActiveWorkout | null) => {
    set({ workout: w });
    persist(w);
  };

  return {
    workout: null,
    hydrated: false,

    async hydrate() {
      let w = await workoutsRepo.loadActive().catch(() => null);
      if (!w) {
        w = await workoutsRepo.fetchServerDraft().catch(() => null);
        if (w) await workoutsRepo.persistActive(w);
      }
      set({ workout: w?.schemaVersion === 1 ? w : null, hydrated: true });
    },

    async start(input) {
      if (get().workout) throw new Error('Ya tienes un entreno en curso.');
      const sessionId = uuid();
      const ids = input.items.map((i) => i.exercise.id);
      const [last, bests] = await Promise.all([
        withTimeout(workoutsRepo.lastPerformance(ids, null), 5000, new Map()),
        withTimeout(workoutsRepo.bests(ids), 5000, new Map()),
      ]);
      const startedAt = nowIso();
      const session = {
        id: sessionId,
        user_id: '',
        routine_id: input.routineId,
        routine_day_id: input.dayId,
        mesocycle_id: null,
        name: input.name.slice(0, 120) || 'Entreno',
        status: 'in_progress' as const,
        local_date: localDate(),
        started_at: startedAt,
        ended_at: null,
        paused_seconds: 0,
        duration_seconds: null,
        total_volume_kg: null,
        total_sets: null,
        working_sets: null,
        pr_count: null,
        perceived_exertion: null,
        bodyweight_kg: input.bodyweightKg,
        notes: null,
        client_updated_at: startedAt,
      };
      const exercises: ActiveExercise[] = input.items.map((it, position) => {
        const we: WorkoutExercise = {
          id: uuid(),
          session_id: sessionId,
          exercise_id: it.exercise.id,
          routine_exercise_id: it.routine_exercise_id,
          replaced_from_exercise_id: null,
          position,
          superset_group: it.superset_group,
          rest_seconds: it.rx.rest_seconds,
          notes: null,
          client_updated_at: startedAt,
        };
        const info = infoFrom(it.exercise);
        const lastRows = last.get(it.exercise.id) ?? [];
        return { we, info, rx: it.rx, sets: initialSets(we, info, it.rx, lastRows, input.settings.weight_increment_kg), last: lastRows, bests: bests.get(it.exercise.id) ?? null };
      });
      const w: ActiveWorkout = { schemaVersion: 1, session, exercises, currentIndex: 0, timer: idleTimer, pausedAt: null, livePRs: [] };
      commit(w);
      await workoutsRepo.syncSession(session);
      for (const ex of exercises) {
        await workoutsRepo.syncExercise(ex.we);
        for (const s of ex.sets) await workoutsRepo.syncSet(s);
      }
    },

    setCurrent(i) {
      const w = get().workout;
      if (!w) return;
      commit({ ...w, currentIndex: Math.max(0, Math.min(w.exercises.length - 1, i)) });
    },

    updateSet(exIdx, setId, patch) {
      const w = get().workout;
      if (!w) return;
      let changed: WorkoutSet | null = null;
      const next = mutateExercise(w, exIdx, (ex) => ({
        ...ex,
        sets: ex.sets.map((s) => (s.id === setId ? (changed = { ...s, ...patch, client_updated_at: nowIso() }) : s)),
      }));
      commit(next);
      if (changed) void workoutsRepo.syncSet(changed);
    },

    toggleSet(exIdx, setId, settings) {
      const w = get().workout;
      const ex = w?.exercises[exIdx];
      const target = ex?.sets.find((s) => s.id === setId);
      if (!w || !ex || !target) return null;
      const completing = !target.is_completed;
      if (completing && target.reps <= 0) return null;
      const updated: WorkoutSet = { ...target, is_completed: completing, completed_at: completing ? nowIso() : null, client_updated_at: nowIso() };
      let next = mutateExercise(w, exIdx, (e) => ({ ...e, sets: e.sets.map((s) => (s.id === setId ? updated : s)) }));
      let prs: string[] = [];
      if (completing) {
        // PR en vivo contra el histórico y contra lo ya hecho hoy.
        const today = ex.sets.filter((s) => s.is_completed && s.set_type !== 'warmup' && s.id !== setId);
        const histBest = ex.bests;
        const bestsNow = {
          best_weight_kg: Math.max(histBest?.best_weight_kg ?? -1, ...today.map((s) => s.weight_kg)),
          best_e1rm: Math.max(histBest?.best_e1rm ?? -1, ...today.map((s) => estimate1RM(s.weight_kg, s.reps) ?? -1)),
          best_set_volume: Math.max(histBest?.best_set_volume ?? -1, ...today.map((s) => setVolume(s))),
        };
        prs = histBest && histBest.sessions_count > 0 ? detectLivePRs(updated, bestsNow) : [];
        if (prs.length) {
          next = {
            ...next,
            livePRs: [...next.livePRs.filter((p) => p.exercise_id !== ex.info.id), { exercise_id: ex.info.id, name_es: ex.info.name_es, kinds: prs, weight_kg: updated.weight_kg, reps: updated.reps }],
          };
        }
        // Superseries: se pasa al siguiente ejercicio del grupo sin descanso; el descanso llega al cerrar la ronda.
        const group = ex.we.superset_group;
        const members = group === null ? [] : next.exercises.map((e, i) => (e.we.superset_group === group ? i : -1)).filter((i) => i >= 0);
        const pendingIn = (i: number) => next.exercises[i]!.sets.some((s) => !s.is_completed);
        const laterPartner = members.find((i) => i > exIdx && pendingIn(i));
        const firstPending = members.find((i) => pendingIn(i));
        if (members.length > 1 && laterPartner !== undefined) {
          next = { ...next, currentIndex: laterPartner };
        } else {
          if (settings.auto_start_rest_timer) {
            const label = members.length > 1 ? 'Superserie' : ex.info.name_es;
            const timer = startTimer(ex.we.rest_seconds ?? ex.rx.rest_seconds, label);
            next = { ...next, timer };
            if (settings.timer_sound_enabled || settings.timer_vibration_enabled) void scheduleRestFinished(new Date(timer.endsAt!), label);
          }
          if (members.length > 1 && firstPending !== undefined) {
            next = { ...next, currentIndex: firstPending };
          } else {
            // Avanza al siguiente ejercicio cuando se completan todas sus series (o toda la superserie).
            const lastOfBlock = members.length > 1 ? Math.max(...members) : exIdx;
            const allDone = members.length > 1 ? firstPending === undefined : next.exercises[exIdx]!.sets.every((s) => s.is_completed);
            if (allDone && lastOfBlock < next.exercises.length - 1 && (exIdx === next.currentIndex || members.includes(next.currentIndex))) next = { ...next, currentIndex: lastOfBlock + 1 };
          }
        }
      }
      commit(next);
      void workoutsRepo.syncSet(updated);
      return { prs };
    },

    addSet(exIdx) {
      const w = get().workout;
      const ex = w?.exercises[exIdx];
      if (!w || !ex) return;
      const lastSet = ex.sets[ex.sets.length - 1];
      const idx = ex.sets.reduce((m, s) => Math.max(m, s.set_index), -1) + 1;
      const s = makeSet(ex.we, idx, lastSet?.set_type === 'warmup' ? 'working' : (lastSet?.set_type ?? 'working'), lastSet?.weight_kg ?? 0, lastSet?.reps ?? ex.rx.rep_min, ex.rx);
      commit(mutateExercise(w, exIdx, (e) => ({ ...e, sets: [...e.sets, s] })));
      void workoutsRepo.syncSet(s);
    },

    removeSet(exIdx, setId) {
      const w = get().workout;
      if (!w) return;
      commit(mutateExercise(w, exIdx, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) })));
      void workoutsRepo.deleteSet(setId);
    },

    async addExercise(e, settings) {
      const w = get().workout;
      if (!w) return;
      const rx = defaultRx(e, settings);
      const position = w.exercises.reduce((m, x) => Math.max(m, x.we.position), -1) + 1;
      const we: WorkoutExercise = {
        id: uuid(),
        session_id: w.session.id,
        exercise_id: e.id,
        routine_exercise_id: null,
        replaced_from_exercise_id: null,
        position,
        superset_group: null,
        rest_seconds: rx.rest_seconds,
        notes: null,
        client_updated_at: nowIso(),
      };
      const info = infoFrom(e);
      // Se agrega al instante; el historial (última vez y récords) llega después si hay red.
      const ex: ActiveExercise = { we, info, rx, sets: initialSets(we, info, rx, [], settings.weight_increment_kg), last: [], bests: null };
      commit({ ...w, exercises: [...w.exercises, ex], currentIndex: w.exercises.length });
      void (async () => {
        await workoutsRepo.syncExercise(we);
        for (const s of ex.sets) await workoutsRepo.syncSet(s);
      })();
      const [last, bests] = await Promise.all([
        withTimeout(workoutsRepo.lastPerformance([e.id], w.session.id), 6000, new Map()),
        withTimeout(workoutsRepo.bests([e.id]), 6000, new Map()),
      ]);
      const lastRows = last.get(e.id) ?? [];
      const cur = get().workout;
      const idx = cur?.exercises.findIndex((x) => x.we.id === we.id) ?? -1;
      if (!cur || idx < 0) return;
      const target = cur.exercises[idx]!;
      const untouched = target.sets.every((s) => !s.is_completed && s.weight_kg === 0);
      let sets = target.sets;
      if (untouched && lastRows.length) {
        const fresh = initialSets(we, info, rx, lastRows, settings.weight_increment_kg);
        sets = target.sets.map((s, i) => ({ ...s, weight_kg: fresh[i]?.weight_kg ?? s.weight_kg, reps: fresh[i]?.reps ?? s.reps, client_updated_at: nowIso() }));
        for (const s of sets) void workoutsRepo.syncSet(s);
      }
      commit(mutateExercise(cur, idx, (x) => ({ ...x, last: lastRows, bests: bests.get(e.id) ?? null, sets })));
    },

    toggleSupersetWithNext(exIdx) {
      const w = get().workout;
      const a = w?.exercises[exIdx];
      const b = w?.exercises[exIdx + 1];
      if (!w || !a || !b) return;
      const t = nowIso();
      let exercises = w.exercises;
      if (a.we.superset_group !== null && a.we.superset_group === b.we.superset_group) {
        // Separar: el bloque se corta entre a y b; los que queden solos pierden el grupo.
        const g = a.we.superset_group;
        const fresh = exercises.reduce((m, e) => Math.max(m, e.we.superset_group ?? 0), 0) + 1;
        exercises = exercises.map((e, i) => (i > exIdx && e.we.superset_group === g ? { ...e, we: { ...e.we, superset_group: fresh, client_updated_at: t } } : e));
        for (const grp of [g, fresh]) {
          const idxs = exercises.map((e, i) => (e.we.superset_group === grp ? i : -1)).filter((i) => i >= 0);
          if (idxs.length === 1) exercises = exercises.map((e, i) => (i === idxs[0] ? { ...e, we: { ...e.we, superset_group: null, client_updated_at: t } } : e));
        }
      } else {
        const g = a.we.superset_group ?? b.we.superset_group ?? Math.min(20, exercises.reduce((m, e) => Math.max(m, e.we.superset_group ?? 0), 0) + 1);
        const old = b.we.superset_group;
        exercises = exercises.map((e, i) =>
          i === exIdx || i === exIdx + 1 || (old !== null && e.we.superset_group === old) ? { ...e, we: { ...e.we, superset_group: g, client_updated_at: t } } : e,
        );
      }
      const changed = exercises.filter((e, i) => e.we !== w.exercises[i]!.we);
      commit({ ...w, exercises });
      for (const e of changed) void workoutsRepo.syncExercise(e.we);
    },

    removeExercise(exIdx) {
      const w = get().workout;
      const ex = w?.exercises[exIdx];
      if (!w || !ex) return;
      const exercises = w.exercises.filter((_, i) => i !== exIdx);
      commit({ ...w, exercises, currentIndex: Math.min(w.currentIndex, Math.max(0, exercises.length - 1)) });
      void workoutsRepo.deleteExercise(ex.we.id);
    },

    async swapExercise(exIdx, e) {
      const w = get().workout;
      const ex = w?.exercises[exIdx];
      if (!w || !ex) return;
      const [last, bests] = await Promise.all([
        withTimeout(workoutsRepo.lastPerformance([e.id], w.session.id), 5000, new Map()),
        withTimeout(workoutsRepo.bests([e.id]), 5000, new Map()),
      ]);
      const we: WorkoutExercise = { ...ex.we, exercise_id: e.id, replaced_from_exercise_id: ex.we.replaced_from_exercise_id ?? ex.we.exercise_id, client_updated_at: nowIso() };
      const info = infoFrom(e);
      const lastRows = last.get(e.id) ?? [];
      const done = ex.sets.filter((s) => s.is_completed);
      // Las series ya hechas se conservan (pasan al nuevo ejercicio vía trigger); las pendientes se recalculan.
      const fresh = initialSets(we, info, ex.rx, lastRows, 2.5).filter((s) => s.set_type !== 'warmup' || done.length === 0);
      const remaining = Math.max(0, fresh.length - done.length);
      const startIdx = ex.sets.reduce((m, s) => Math.max(m, s.set_index), -1) + 1;
      const pending = fresh.slice(fresh.length - remaining).map((s, i) => ({ ...s, set_index: startIdx + i }));
      for (const s of ex.sets.filter((x) => !x.is_completed)) void workoutsRepo.deleteSet(s.id);
      const updated: ActiveExercise = { ...ex, we, info, last: lastRows, bests: bests.get(e.id) ?? null, sets: [...done.map((s) => ({ ...s, exercise_id: e.id })), ...pending] };
      const cur = get().workout ?? w;
      commit(mutateExercise(cur, exIdx, () => updated));
      await workoutsRepo.syncExercise(we);
      for (const s of pending) await workoutsRepo.syncSet(s);
    },

    setExerciseNote(exIdx, note) {
      const w = get().workout;
      const ex = w?.exercises[exIdx];
      if (!w || !ex) return;
      const we = { ...ex.we, notes: note.trim() || null, client_updated_at: nowIso() };
      commit(mutateExercise(w, exIdx, (e) => ({ ...e, we })));
      void workoutsRepo.syncExercise(we);
    },

    startRest(seconds, label, sound) {
      const w = get().workout;
      if (!w) return;
      const timer = startTimer(seconds, label);
      commit({ ...w, timer });
      if (sound) void scheduleRestFinished(new Date(timer.endsAt!), label);
    },

    adjustRest(delta) {
      const w = get().workout;
      if (!w || !isActive(w.timer)) return;
      const timer = adjustTimer(w.timer, delta);
      commit({ ...w, timer });
      if (timer.endsAt) void scheduleRestFinished(new Date(timer.endsAt), timer.label);
      else if (timer.pausedRemainingMs === null) void cancelRestFinished();
    },

    toggleRestPause() {
      const w = get().workout;
      if (!w || !isActive(w.timer)) return;
      if (w.timer.endsAt) {
        commit({ ...w, timer: pauseTimer(w.timer) });
        void cancelRestFinished();
      } else {
        const timer = resumeTimer(w.timer);
        commit({ ...w, timer });
        if (timer.endsAt) void scheduleRestFinished(new Date(timer.endsAt), timer.label);
      }
    },

    skipRest() {
      const w = get().workout;
      if (!w) return;
      commit({ ...w, timer: idleTimer });
      void cancelRestFinished();
    },

    togglePause() {
      const w = get().workout;
      if (!w) return;
      if (w.pausedAt) {
        const add = Math.round((Date.now() - w.pausedAt) / 1000);
        const session = { ...w.session, paused_seconds: w.session.paused_seconds + add, client_updated_at: nowIso() };
        commit({ ...w, session, pausedAt: null });
        void workoutsRepo.syncSession(session);
      } else {
        commit({ ...w, pausedAt: Date.now() });
      }
    },

    setSessionNotes(notes) {
      const w = get().workout;
      if (!w) return;
      const session = { ...w.session, notes: notes.trim() || null, client_updated_at: nowIso() };
      commit({ ...w, session });
      void workoutsRepo.syncSession(session);
    },

    async finish({ rpe, notes }) {
      const w = get().workout;
      if (!w) throw new Error('No hay entreno en curso.');
      const endedAt = nowIso();
      const paused = w.pausedAt ? Math.round((Date.now() - w.pausedAt) / 1000) : 0;
      const session = { ...w.session, paused_seconds: w.session.paused_seconds + paused, perceived_exertion: rpe, notes: notes?.trim() || w.session.notes, client_updated_at: nowIso() };
      await workoutsRepo.syncSession(session);
      // Las series sin completar no cuentan: se eliminan para no ensuciar el historial.
      for (const ex of w.exercises) for (const s of ex.sets) if (!s.is_completed) await workoutsRepo.deleteSet(s.id);
      for (const ex of w.exercises) if (!ex.sets.some((s) => s.is_completed)) await workoutsRepo.deleteExercise(ex.we.id);
      const fallback = localSummary({ ...w, session, pausedAt: null }, endedAt);
      await kvCache.set(`summary:${w.session.id}`, fallback);
      const summary = await workoutsRepo.finalize(w.session.id, endedAt).catch(() => null);
      void cancelRestFinished();
      if (backupTimer) clearTimeout(backupTimer);
      backupTimer = null;
      await workoutsRepo.clearActive();
      set({ workout: null });
      if (summary) await kvCache.set(`summary:${w.session.id}`, summary);
      return summary ?? fallback;
    },

    async discard() {
      const w = get().workout;
      if (!w) return;
      void cancelRestFinished();
      if (backupTimer) clearTimeout(backupTimer);
      backupTimer = null;
      await workoutsRepo.abandon(w.session);
      await workoutsRepo.clearActive();
      set({ workout: null });
    },
  };
});
