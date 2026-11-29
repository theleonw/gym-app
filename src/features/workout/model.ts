import type { RestTimerState } from '@/domain/timer/rest-timer';
import type { ExerciseBests, LastPerformanceRow, WorkoutExercise, WorkoutSession, WorkoutSet } from '@/data/types';

export interface PlayerExerciseInfo {
  id: string;
  name_es: string;
  thumbnail_url: string | null;
  media_gif_url: string | null;
  media_image_url: string | null;
  equipment: string[];
  primary_muscles: string[];
  cues: string[];
}

export interface Prescription {
  target_sets: number;
  warmup_sets: number;
  rep_min: number;
  rep_max: number;
  target_rir: number | null;
  rest_seconds: number;
  notes: string | null;
}

export interface ActiveExercise {
  we: WorkoutExercise;
  info: PlayerExerciseInfo;
  rx: Prescription;
  sets: WorkoutSet[];
  last: LastPerformanceRow[];
  bests: ExerciseBests | null;
}

/** Estado completo del entreno en curso. Se persiste en IndexedDB en cada cambio. */
export interface ActiveWorkout {
  schemaVersion: 1;
  session: WorkoutSession;
  exercises: ActiveExercise[];
  currentIndex: number;
  timer: RestTimerState;
  /** Epoch ms en que se pausó el cronómetro total; null si corre. */
  pausedAt: number | null;
  livePRs: { exercise_id: string; name_es: string; kinds: string[]; weight_kg: number; reps: number }[];
}
