export type SetType = 'warmup' | 'working' | 'drop' | 'failure' | 'backoff';

export interface SetLike {
  weight_kg: number;
  reps: number;
  set_type: SetType;
  is_completed: boolean;
}

/** 1RM estimado (Epley). Solo fiable hasta ~12 reps; devuelve null fuera de rango. */
export function estimate1RM(weightKg: number, reps: number): number | null {
  if (weightKg <= 0 || reps <= 0 || reps > 12) return null;
  if (reps === 1) return round(weightKg, 1);
  return round(weightKg * (1 + reps / 30), 1);
}

export const setVolume = (s: Pick<SetLike, 'weight_kg' | 'reps'>): number => s.weight_kg * s.reps;

export const isWorkingSet = (s: SetLike): boolean => s.is_completed && s.set_type !== 'warmup';

export interface SessionTotals {
  completedSets: number;
  workingSets: number;
  volumeKg: number;
}

/** Totales en vivo para el player (misma regla que finalize_workout_session en la BD). */
export function sessionTotals(sets: readonly SetLike[]): SessionTotals {
  let completedSets = 0;
  let workingSets = 0;
  let volumeKg = 0;
  for (const s of sets) {
    if (!s.is_completed) continue;
    completedSets++;
    if (s.set_type !== 'warmup') {
      workingSets++;
      volumeKg += setVolume(s);
    }
  }
  return { completedSets, workingSets, volumeKg: round(volumeKg, 1) };
}

export interface Bests {
  best_weight_kg: number | null;
  best_e1rm: number | null;
  best_set_volume: number | null;
}

export type LivePR = 'max_weight' | 'max_e1rm' | 'max_set_volume';

/** Detecta en vivo si una serie recién completada supera las marcas históricas. */
export function detectLivePRs(set: Pick<SetLike, 'weight_kg' | 'reps' | 'set_type'>, bests: Bests | undefined): LivePR[] {
  if (!bests || set.set_type === 'warmup' || set.weight_kg <= 0 || set.reps <= 0) return [];
  const prs: LivePR[] = [];
  if (bests.best_weight_kg !== null && set.weight_kg > bests.best_weight_kg) prs.push('max_weight');
  const e1rm = estimate1RM(set.weight_kg, set.reps);
  if (e1rm !== null && bests.best_e1rm !== null && e1rm > bests.best_e1rm) prs.push('max_e1rm');
  if (bests.best_set_volume !== null && setVolume(set) > bests.best_set_volume) prs.push('max_set_volume');
  return prs;
}

export function round(n: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}
