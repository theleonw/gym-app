/**
 * Tipos de filas de la base de datos (espejo de supabase/migrations).
 * Cuando el proyecto esté enlazado, `npm run supabase:types` genera database.types.ts completo.
 */
import type { CardioIntensity, CardioType } from '@/domain/cardio/calories';
import type { SetType } from '@/domain/metrics/metrics';

export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string;

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type TrainingGoal = 'recomposition' | 'muscle_gain' | 'fat_loss' | 'strength' | 'maintenance';
export type BiologicalSex = 'male' | 'female' | 'other' | 'prefer_not_to_say';
export type MovementPattern =
  | 'horizontal_push' | 'vertical_push' | 'horizontal_pull' | 'vertical_pull'
  | 'squat' | 'hinge' | 'lunge' | 'hip_extension' | 'hip_abduction' | 'hip_adduction'
  | 'knee_flexion' | 'knee_extension' | 'elbow_flexion' | 'elbow_extension'
  | 'shoulder_abduction' | 'shoulder_rear_delt' | 'chest_fly' | 'calf_raise'
  | 'core_anti_extension' | 'core_flexion' | 'core_rotation' | 'carry' | 'other';
export type MuscleRole = 'primary' | 'secondary';
export type RecordType = 'max_weight' | 'max_e1rm' | 'max_set_volume' | 'max_reps_at_weight';
export type WorkoutStatus = 'in_progress' | 'completed' | 'abandoned';
export type { CardioIntensity, CardioType, SetType };

export interface Profile {
  id: UUID;
  display_name: string | null;
  sex: BiologicalSex | null;
  birth_date: ISODate | null;
  height_cm: number | null;
  unit_system: 'metric' | 'imperial';
  timezone: string;
  locale: string;
  onboarding_completed_at: ISODateTime | null;
}

export interface TrainingProfile {
  user_id: UUID;
  experience_level: ExperienceLevel;
  goal: TrainingGoal;
  days_per_week: number;
  session_minutes_min: number;
  session_minutes_max: number;
  preferred_weekdays: number[];
  priority_muscles: string[];
  start_weight_kg: number | null;
  target_weight_kg: number | null;
  target_body_fat_pct: number | null;
  composition_goal_notes: string | null;
  only_standard_equipment: boolean;
}

export interface UserSettings {
  user_id: UUID;
  default_rest_seconds: number;
  auto_start_rest_timer: boolean;
  timer_sound_enabled: boolean;
  timer_vibration_enabled: boolean;
  keep_screen_awake: boolean;
  weight_increment_kg: number;
  daily_steps_goal: number;
  week_starts_on: number;
  show_warmup_in_volume: boolean;
}

export interface Injury {
  id: UUID;
  body_part: string;
  description: string | null;
  severity: number;
  avoid_patterns: MovementPattern[];
  avoid_exercise_ids: UUID[];
  is_active: boolean;
}

export interface MuscleGroup {
  key: string;
  name_es: string;
  region: 'upper' | 'lower' | 'core';
  sort_order: number;
}

export interface Equipment {
  key: string;
  name_es: string;
  category: 'free_weight' | 'machine' | 'cable' | 'bodyweight' | 'accessory' | 'cardio';
  is_standard: boolean;
  sort_order: number;
}

export interface Exercise {
  id: UUID;
  owner_id: UUID | null;
  source: 'seed' | 'wger' | 'exercisedb' | 'custom';
  slug: string;
  name_es: string;
  name_en: string | null;
  movement_pattern: MovementPattern;
  mechanic: 'compound' | 'isolation';
  is_unilateral: boolean;
  difficulty: number;
  instructions: string[];
  cues: string[];
  common_mistakes: string[];
  media_gif_url: string | null;
  media_image_url: string | null;
  media_video_url: string | null;
  thumbnail_url: string | null;
  default_rest_seconds: number | null;
  is_archived: boolean;
  updated_at: ISODateTime;
}

/** Ejercicio con músculos y equipamiento ya resueltos (lo que usa la UI). */
export interface ExerciseFull extends Exercise {
  muscles: { muscle_key: string; role: MuscleRole }[];
  equipment: string[];
}

export interface Routine {
  id: UUID;
  user_id: UUID;
  mesocycle_id: UUID | null;
  parent_routine_id: UUID | null;
  ai_generation_id: UUID | null;
  name: string;
  description: string | null;
  source: 'ai' | 'manual' | 'template' | 'imported';
  is_active: boolean;
  is_template: boolean;
  version: number;
  archived_at: ISODateTime | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface RoutineDay {
  id: UUID;
  routine_id: UUID;
  position: number;
  name: string;
  focus: string | null;
  weekday: number | null;
  estimated_minutes: number | null;
  notes: string | null;
}

export interface RoutineExercise {
  id: UUID;
  routine_day_id: UUID;
  exercise_id: UUID;
  position: number;
  superset_group: number | null;
  target_sets: number;
  warmup_sets: number;
  rep_min: number;
  rep_max: number;
  target_rir: number | null;
  rest_seconds: number;
  tempo: string | null;
  notes: string | null;
}

export interface RoutineDayFull extends RoutineDay {
  exercises: RoutineExercise[];
}

export interface RoutineFull extends Routine {
  days: RoutineDayFull[];
}

export interface WorkoutSession {
  id: UUID;
  user_id: UUID;
  routine_id: UUID | null;
  routine_day_id: UUID | null;
  mesocycle_id: UUID | null;
  name: string;
  status: WorkoutStatus;
  local_date: ISODate;
  started_at: ISODateTime;
  ended_at: ISODateTime | null;
  paused_seconds: number;
  duration_seconds: number | null;
  total_volume_kg: number | null;
  total_sets: number | null;
  working_sets: number | null;
  pr_count: number | null;
  perceived_exertion: number | null;
  bodyweight_kg: number | null;
  notes: string | null;
  client_updated_at: ISODateTime;
}

export interface WorkoutExercise {
  id: UUID;
  session_id: UUID;
  exercise_id: UUID;
  routine_exercise_id: UUID | null;
  replaced_from_exercise_id: UUID | null;
  position: number;
  superset_group: number | null;
  rest_seconds: number | null;
  notes: string | null;
  client_updated_at: ISODateTime;
}

export interface WorkoutSet {
  id: UUID;
  workout_exercise_id: UUID;
  session_id?: UUID;
  exercise_id?: UUID;
  set_index: number;
  set_type: SetType;
  weight_kg: number;
  reps: number;
  rir: number | null;
  target_rep_min: number | null;
  target_rep_max: number | null;
  is_completed: boolean;
  completed_at: ISODateTime | null;
  rest_seconds_taken: number | null;
  client_updated_at: ISODateTime;
}

export interface LastPerformanceRow {
  exercise_id: UUID;
  session_id: UUID;
  performed_on: ISODate;
  set_index: number;
  set_type: SetType;
  weight_kg: number;
  reps: number;
  rir: number | null;
  estimated_1rm: number | null;
}

export interface ExerciseBests {
  exercise_id: UUID;
  best_weight_kg: number | null;
  best_e1rm: number | null;
  best_set_volume: number | null;
  sessions_count: number;
  last_performed: ISODate | null;
}

export interface SessionSummary {
  session_id: UUID;
  name: string;
  local_date: ISODate;
  started_at: ISODateTime;
  ended_at: ISODateTime;
  duration_seconds: number;
  total_volume_kg: number;
  total_sets: number;
  working_sets: number;
  pr_count: number;
  exercises: {
    exercise_id: UUID;
    name_es: string;
    sets_completed: number;
    volume_kg: number;
    top_weight_kg: number | null;
    best_e1rm: number | null;
  }[];
  personal_records: {
    exercise_id: UUID;
    name_es: string;
    record_type: RecordType;
    value: number;
    previous_value: number | null;
    weight_kg: number | null;
    reps: number | null;
  }[];
}

export interface PersonalRecord {
  id: UUID;
  exercise_id: UUID;
  record_type: RecordType;
  value: number;
  previous_value: number | null;
  weight_kg: number | null;
  reps: number | null;
  session_id: UUID | null;
  achieved_at: ISODateTime;
}

export interface BodyWeightLog {
  id: UUID;
  measured_at: ISODateTime;
  local_date: ISODate;
  weight_kg: number;
  body_fat_pct: number | null;
  conditions: 'fasted_morning' | 'post_meal' | 'post_workout' | 'evening' | 'other' | null;
  notes: string | null;
}

export interface BodyMeasurement {
  id: UUID;
  local_date: ISODate;
  neck_cm: number | null;
  shoulders_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hips_cm: number | null;
  arm_left_cm: number | null;
  arm_right_cm: number | null;
  forearm_cm: number | null;
  thigh_left_cm: number | null;
  thigh_right_cm: number | null;
  calf_cm: number | null;
  notes: string | null;
}

export interface DailySteps {
  local_date: ISODate;
  steps: number;
  goal_steps: number;
  distance_km: number | null;
  source: 'manual' | 'health_connect' | 'device_sensor' | 'import';
}

export interface CardioSession {
  id: UUID;
  workout_session_id: UUID | null;
  cardio_type: CardioType;
  intensity: CardioIntensity;
  local_date: ISODate;
  started_at: ISODateTime;
  duration_seconds: number;
  distance_km: number | null;
  speed_kmh: number | null;
  incline_pct: number | null;
  resistance_level: number | null;
  avg_heart_rate: number | null;
  rpe: number | null;
  calories_kcal: number | null;
  calories_estimated: boolean;
  notes: string | null;
  client_updated_at: ISODateTime;
}

export interface Entitlement {
  feature_key: FeatureKey;
  kind: 'boolean' | 'quota';
  enabled: boolean;
  quota_limit: number | null;
  quota_period: 'month' | 'lifetime' | null;
  used: number;
  remaining: number | null;
  plan_id: string;
}

export type FeatureKey =
  | 'ai_routine_generation'
  | 'ai_routine_adaptation'
  | 'ai_exercise_swap'
  | 'ai_progression_analysis'
  | 'saved_routines'
  | 'custom_exercises'
  | 'advanced_analytics'
  | 'data_export'
  | 'progress_photos'
  | 'health_connect_sync';

export interface WeeklySummaryRow {
  week_start: ISODate;
  sessions: number;
  training_minutes: number;
  working_sets: number;
  total_volume_kg: number;
  prs: number;
  cardio_sessions: number;
  cardio_minutes: number;
  cardio_kcal: number;
  avg_steps: number | null;
  step_goal_days: number;
  logged_step_days: number;
  avg_bodyweight_kg: number | null;
}

export interface Streaks {
  training_current_weeks: number;
  training_best_weeks: number;
  training_sessions_this_week: number;
  training_target_per_week: number;
  steps_current_days: number;
  steps_best_days: number;
  steps_today: number;
  steps_goal_today: number;
}

export interface MuscleVolumeRow {
  week_start: ISODate;
  muscle_key: string;
  effective_sets: number;
  direct_sets: number;
  weighted_volume_kg: number;
}

export interface ExerciseProgressRow {
  exercise_id: UUID;
  session_id: UUID;
  local_date: ISODate;
  top_weight_kg: number;
  best_e1rm: number | null;
  volume_kg: number;
  working_sets: number;
  total_reps: number;
}

export interface CalendarDay {
  local_date: ISODate;
  workouts: number;
  volume_kg: number;
  prs: number;
  cardio_minutes: number;
  steps: number | null;
  steps_goal_met: boolean | null;
  bodyweight_kg: number | null;
}

export interface BodyweightTrendRow {
  local_date: ISODate;
  weight_kg: number;
  readings: number;
  avg_7d: number;
  readings_7d: number;
  delta_vs_prev_7d: number | null;
}

export interface AlternativeSuggestion {
  exercise_id: UUID;
  name_es: string;
  movement_pattern: MovementPattern;
  thumbnail_url: string | null;
  score: number;
  same_pattern: boolean;
  shared_primary: number;
  equipment_available: boolean;
}
