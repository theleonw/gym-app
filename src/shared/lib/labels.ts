import type { ExperienceLevel, MovementPattern, TrainingGoal } from '@/data/types';

export const GOAL_LABELS: Record<TrainingGoal, string> = {
  recomposition: 'Recomposición corporal',
  muscle_gain: 'Ganar músculo',
  fat_loss: 'Perder grasa',
  strength: 'Fuerza',
  maintenance: 'Mantenimiento',
};

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  beginner: 'Principiante (<1 año)',
  intermediate: 'Intermedio (1-3 años)',
  advanced: 'Avanzado (3+ años)',
};

export const PATTERN_LABELS: Record<MovementPattern, string> = {
  horizontal_push: 'Empuje horizontal',
  vertical_push: 'Empuje vertical (sobre la cabeza)',
  horizontal_pull: 'Remo',
  vertical_pull: 'Jalón / dominada',
  squat: 'Sentadilla',
  hinge: 'Bisagra (peso muerto)',
  lunge: 'Zancada',
  hip_extension: 'Extensión de cadera',
  hip_abduction: 'Abducción',
  hip_adduction: 'Aducción',
  knee_flexion: 'Curl femoral',
  knee_extension: 'Extensión de rodilla',
  elbow_flexion: 'Curl de bíceps',
  elbow_extension: 'Extensión de tríceps',
  shoulder_abduction: 'Elevación lateral',
  shoulder_rear_delt: 'Deltoide posterior',
  chest_fly: 'Aperturas',
  calf_raise: 'Pantorrilla',
  core_anti_extension: 'Core (anti-extensión)',
  core_flexion: 'Core (flexión)',
  core_rotation: 'Core (rotación)',
  carry: 'Cargas',
  other: 'Otro',
};

export const SET_TYPE_LABELS = {
  warmup: { short: 'C', long: 'Calentamiento' },
  working: { short: 'E', long: 'Efectiva' },
  drop: { short: 'D', long: 'Drop set' },
  failure: { short: 'F', long: 'Al fallo' },
  backoff: { short: 'B', long: 'Back-off' },
} as const;

export const RECORD_LABELS = {
  max_weight: 'Mayor peso',
  max_e1rm: '1RM estimado',
  max_set_volume: 'Mayor volumen en una serie',
  max_reps_at_weight: 'Más reps con ese peso',
} as const;
