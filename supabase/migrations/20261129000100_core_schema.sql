-- =============================================================================
-- 20261129000100_core_schema.sql
-- Esquema relacional principal: tipos, catálogos, perfil, rutinas, entrenos,
-- seguimiento corporal, cardio/pasos, IA y monetización.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- Esquema privado: funciones internas que NO se exponen vía PostgREST.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to service_role;

-- -----------------------------------------------------------------------------
-- Tipos enumerados
-- -----------------------------------------------------------------------------
create type public.experience_level as enum ('beginner', 'intermediate', 'advanced');
create type public.training_goal    as enum ('recomposition', 'muscle_gain', 'fat_loss', 'strength', 'maintenance');
create type public.biological_sex   as enum ('male', 'female', 'other', 'prefer_not_to_say');
create type public.unit_system      as enum ('metric', 'imperial');
create type public.muscle_role      as enum ('primary', 'secondary');
create type public.body_region      as enum ('upper', 'lower', 'core');

create type public.movement_pattern as enum (
  'horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull',
  'squat', 'hinge', 'lunge', 'hip_extension', 'hip_abduction', 'hip_adduction',
  'knee_flexion', 'knee_extension', 'elbow_flexion', 'elbow_extension',
  'shoulder_abduction', 'shoulder_rear_delt', 'chest_fly', 'calf_raise',
  'core_anti_extension', 'core_flexion', 'core_rotation', 'carry', 'other'
);

create type public.exercise_mechanic  as enum ('compound', 'isolation');
create type public.exercise_source    as enum ('seed', 'wger', 'exercisedb', 'custom');
create type public.routine_source     as enum ('ai', 'manual', 'template', 'imported');
create type public.mesocycle_status   as enum ('planned', 'active', 'completed', 'abandoned');
create type public.workout_status     as enum ('in_progress', 'completed', 'abandoned');
create type public.set_type           as enum ('warmup', 'working', 'drop', 'failure', 'backoff');
create type public.record_type        as enum ('max_weight', 'max_e1rm', 'max_set_volume', 'max_reps_at_weight');
create type public.cardio_type        as enum (
  'treadmill', 'stationary_bike', 'elliptical', 'stair_climber', 'rower',
  'outdoor_walk', 'outdoor_run', 'outdoor_bike', 'swimming', 'hiit', 'other'
);
create type public.cardio_intensity   as enum ('low', 'moderate', 'high', 'intervals');
create type public.ai_task            as enum ('generate_routine', 'adapt_routine', 'swap_exercise', 'progression_analysis');
create type public.ai_status          as enum ('pending', 'succeeded', 'failed', 'rejected');
create type public.subscription_status as enum ('active', 'trialing', 'past_due', 'canceled', 'expired');
create type public.data_source        as enum ('manual', 'health_connect', 'device_sensor', 'import');
create type public.feature_kind       as enum ('boolean', 'quota');
create type public.quota_period       as enum ('month', 'lifetime');

-- =============================================================================
-- MONETIZACIÓN: planes, features y suscripciones
-- =============================================================================
create table public.plans (
  id            text primary key,                       -- 'free' | 'premium' | 'founder'
  name          text not null,
  description   text,
  is_premium    boolean not null default false,
  price_cents   integer not null default 0 check (price_cents >= 0),
  currency      char(3) not null default 'USD',
  billing_period text check (billing_period in ('month', 'year', 'lifetime')),
  is_public     boolean not null default true,          -- 'founder' no se muestra en el paywall
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now()
);

create table public.features (
  key           text primary key,                       -- p.ej. 'ai_routine_generation'
  name          text not null,
  description   text,
  kind          public.feature_kind not null,
  created_at    timestamptz not null default now()
);

create table public.plan_features (
  plan_id       text not null references public.plans(id) on delete cascade,
  feature_key   text not null references public.features(key) on delete cascade,
  enabled       boolean not null default true,
  quota_limit   integer check (quota_limit is null or quota_limit >= 0), -- null = ilimitado
  quota_period  public.quota_period,
  primary key (plan_id, feature_key)
);

create table public.subscriptions (
  user_id                  uuid primary key references auth.users(id) on delete cascade,
  plan_id                  text not null default 'free' references public.plans(id),
  status                   public.subscription_status not null default 'active',
  provider                 text not null default 'manual' check (provider in ('manual', 'google_play', 'stripe', 'app_store')),
  provider_customer_id     text,
  provider_subscription_id text,
  current_period_start     timestamptz,
  current_period_end       timestamptz,               -- null = sin vencimiento
  cancel_at_period_end     boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index subscriptions_plan_idx on public.subscriptions (plan_id);
create unique index subscriptions_provider_sub_uidx
  on public.subscriptions (provider, provider_subscription_id)
  where provider_subscription_id is not null;

-- Excepciones por usuario (betas, regalos, cuenta propietaria).
create table public.user_feature_overrides (
  user_id       uuid not null references auth.users(id) on delete cascade,
  feature_key   text not null references public.features(key) on delete cascade,
  enabled       boolean not null,
  quota_limit   integer check (quota_limit is null or quota_limit >= 0),
  quota_period  public.quota_period,
  reason        text,
  expires_at    timestamptz,
  created_at    timestamptz not null default now(),
  primary key (user_id, feature_key)
);

-- =============================================================================
-- CATÁLOGOS GLOBALES
-- =============================================================================
create table public.muscle_groups (
  key           text primary key,                       -- 'chest', 'lats', 'quads'...
  name_es       text not null,
  name_en       text not null,
  region        public.body_region not null,
  sort_order    smallint not null default 0
);

create table public.equipment (
  key           text primary key,                       -- 'barbell', 'dumbbell', 'cable'...
  name_es       text not null,
  name_en       text not null,
  category      text not null check (category in ('free_weight', 'machine', 'cable', 'bodyweight', 'accessory', 'cardio')),
  is_standard   boolean not null default true,          -- false = máquina rara / poco común
  sort_order    smallint not null default 0
);

-- =============================================================================
-- PERFIL DE USUARIO
-- =============================================================================
create table public.profiles (
  id                       uuid primary key references auth.users(id) on delete cascade,
  display_name             text check (char_length(display_name) <= 80),
  sex                      public.biological_sex,
  birth_date               date check (birth_date > '1900-01-01'),
  height_cm                numeric(5,1) check (height_cm between 100 and 250),
  unit_system              public.unit_system not null default 'metric',
  timezone                 text not null default 'America/Bogota',
  locale                   text not null default 'es-CO',
  onboarding_completed_at  timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table public.training_profiles (
  user_id                  uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  experience_level         public.experience_level not null default 'intermediate',
  goal                     public.training_goal not null default 'recomposition',
  days_per_week            smallint not null default 5 check (days_per_week between 1 and 7),
  session_minutes_min      smallint not null default 80 check (session_minutes_min between 15 and 240),
  session_minutes_max      smallint not null default 90 check (session_minutes_max between 15 and 240),
  preferred_weekdays       smallint[] not null default '{}',     -- 1=lunes ... 7=domingo (ISO)
  priority_muscles         text[] not null default '{}',         -- keys de muscle_groups
  start_weight_kg          numeric(5,2) check (start_weight_kg between 25 and 350),
  target_weight_kg         numeric(5,2) check (target_weight_kg between 25 and 350),
  target_body_fat_pct      numeric(4,1) check (target_body_fat_pct between 3 and 60),
  composition_goal_notes   text check (char_length(composition_goal_notes) <= 1000),
  only_standard_equipment  boolean not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint training_profiles_minutes_ck check (session_minutes_min <= session_minutes_max)
);

create table public.user_equipment (
  user_id        uuid not null references auth.users(id) on delete cascade default auth.uid(),
  equipment_key  text not null references public.equipment(key) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (user_id, equipment_key)
);
create index user_equipment_equipment_idx on public.user_equipment (equipment_key);

create table public.user_injuries (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade default auth.uid(),
  body_part         text not null check (char_length(body_part) between 2 and 80),   -- 'hombro derecho', 'lumbar'
  description       text check (char_length(description) <= 1000),
  severity          smallint not null default 2 check (severity between 1 and 5),
  avoid_patterns    public.movement_pattern[] not null default '{}',
  avoid_exercise_ids uuid[] not null default '{}',
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index user_injuries_user_active_idx on public.user_injuries (user_id) where is_active;

create table public.user_settings (
  user_id                 uuid primary key references auth.users(id) on delete cascade,
  default_rest_seconds    smallint not null default 120 check (default_rest_seconds between 10 and 900),
  auto_start_rest_timer   boolean not null default true,
  timer_sound_enabled     boolean not null default true,
  timer_vibration_enabled boolean not null default true,
  keep_screen_awake       boolean not null default true,
  weight_increment_kg     numeric(4,2) not null default 2.5 check (weight_increment_kg > 0),
  daily_steps_goal        integer not null default 10000 check (daily_steps_goal between 1000 and 60000),
  week_starts_on          smallint not null default 1 check (week_starts_on in (1, 7)),
  show_warmup_in_volume   boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- =============================================================================
-- EJERCICIOS (catálogo global cacheado + ejercicios propios)
-- =============================================================================
create table public.exercises (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid references auth.users(id) on delete cascade default auth.uid(), -- null = global
  source            public.exercise_source not null,
  external_id       text,                                   -- id en wger / ExerciseDB
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_es           text not null check (char_length(name_es) between 2 and 120),
  name_en           text,
  movement_pattern  public.movement_pattern not null default 'other',
  mechanic          public.exercise_mechanic not null default 'compound',
  is_unilateral     boolean not null default false,
  difficulty        smallint not null default 2 check (difficulty between 1 and 3),
  instructions      text[] not null default '{}',           -- paso a paso
  cues              text[] not null default '{}',           -- cues de postura/control
  common_mistakes   text[] not null default '{}',
  media_gif_url     text,
  media_image_url   text,
  media_video_url   text,
  thumbnail_url     text,
  default_rest_seconds smallint check (default_rest_seconds between 10 and 900),
  raw_payload       jsonb,                                  -- respuesta original de la API (auditoría)
  media_cached_at   timestamptz,
  is_archived       boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint exercises_custom_owner_ck check ((source = 'custom') = (owner_id is not null))
);
create unique index exercises_source_external_uidx on public.exercises (source, external_id) where external_id is not null;
create unique index exercises_global_slug_uidx on public.exercises (slug) where owner_id is null;
create unique index exercises_owner_slug_uidx  on public.exercises (owner_id, slug) where owner_id is not null;
create index exercises_owner_idx    on public.exercises (owner_id) where owner_id is not null;
create index exercises_pattern_idx  on public.exercises (movement_pattern) where not is_archived;
create index exercises_name_es_trgm on public.exercises using gin (name_es extensions.gin_trgm_ops);
create index exercises_name_en_trgm on public.exercises using gin (name_en extensions.gin_trgm_ops);

create table public.exercise_muscles (
  exercise_id  uuid not null references public.exercises(id) on delete cascade,
  muscle_key   text not null references public.muscle_groups(key),
  role         public.muscle_role not null,
  primary key (exercise_id, muscle_key)
);
create index exercise_muscles_muscle_idx on public.exercise_muscles (muscle_key, role);

create table public.exercise_equipment (
  exercise_id    uuid not null references public.exercises(id) on delete cascade,
  equipment_key  text not null references public.equipment(key),
  primary key (exercise_id, equipment_key)
);
create index exercise_equipment_equipment_idx on public.exercise_equipment (equipment_key);

create table public.user_favorite_exercises (
  user_id      uuid not null references auth.users(id) on delete cascade default auth.uid(),
  exercise_id  uuid not null references public.exercises(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, exercise_id)
);
create index user_favorite_exercises_exercise_idx on public.user_favorite_exercises (exercise_id);

-- Notas personales por ejercicio (ajuste de asiento, agarre, máquina del gym...).
create table public.user_exercise_notes (
  user_id      uuid not null references auth.users(id) on delete cascade default auth.uid(),
  exercise_id  uuid not null references public.exercises(id) on delete cascade,
  note         text not null check (char_length(note) <= 2000),
  rest_seconds_override smallint check (rest_seconds_override between 10 and 900),
  updated_at   timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

-- =============================================================================
-- IA: registro de generaciones (también es el contador de cuotas)
-- =============================================================================
create table public.ai_generations (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  task            public.ai_task not null,
  status          public.ai_status not null default 'pending',
  provider        text not null check (provider in ('anthropic', 'gemini')),
  model           text not null,
  prompt_version  text not null,
  input_context   jsonb not null,                -- perfil/rutina enviada (sin datos sensibles extra)
  output_json     jsonb,                         -- respuesta ya validada contra el schema
  error_code      text,
  error_detail    text,
  attempts        smallint not null default 1 check (attempts between 1 and 5),
  input_tokens    integer,
  output_tokens   integer,
  latency_ms      integer,
  created_at      timestamptz not null default now(),
  completed_at    timestamptz
);
create index ai_generations_user_task_created_idx on public.ai_generations (user_id, task, created_at desc);

-- =============================================================================
-- MESOCICLOS Y RUTINAS
-- =============================================================================
create table public.mesocycles (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name           text not null check (char_length(name) between 1 and 120),
  focus          text check (char_length(focus) <= 500),
  status         public.mesocycle_status not null default 'planned',
  start_date     date not null,
  weeks          smallint not null default 6 check (weeks between 1 and 16),
  deload_week    smallint check (deload_week between 1 and 16),
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  end_date       date generated always as (start_date + (weeks * 7 - 1)) stored,
  constraint mesocycles_deload_ck check (deload_week is null or deload_week <= weeks)
);
create index mesocycles_user_start_idx on public.mesocycles (user_id, start_date desc);
create unique index mesocycles_one_active_uidx on public.mesocycles (user_id) where status = 'active';

create table public.routines (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade default auth.uid(),
  mesocycle_id      uuid references public.mesocycles(id) on delete set null,
  parent_routine_id uuid references public.routines(id) on delete set null,  -- versión anterior (adaptaciones IA)
  ai_generation_id  uuid references public.ai_generations(id) on delete set null,
  name              text not null check (char_length(name) between 1 and 120),
  description       text check (char_length(description) <= 2000),
  source            public.routine_source not null default 'manual',
  is_active         boolean not null default false,
  is_template       boolean not null default false,
  version           integer not null default 1 check (version >= 1),
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index routines_user_updated_idx on public.routines (user_id, updated_at desc) where archived_at is null;
create index routines_mesocycle_idx on public.routines (mesocycle_id) where mesocycle_id is not null;
create index routines_parent_idx    on public.routines (parent_routine_id) where parent_routine_id is not null;
create index routines_ai_generation_idx on public.routines (ai_generation_id) where ai_generation_id is not null;
create unique index routines_one_active_uidx on public.routines (user_id) where is_active and archived_at is null;

create table public.routine_days (
  id                uuid primary key default gen_random_uuid(),
  routine_id        uuid not null references public.routines(id) on delete cascade,
  user_id           uuid not null references auth.users(id) on delete cascade,  -- heredado por trigger
  position          smallint not null check (position >= 0),
  name              text not null check (char_length(name) between 1 and 80),  -- 'Push A', 'Pierna (cuádriceps)'
  focus             text check (char_length(focus) <= 300),
  weekday           smallint check (weekday between 1 and 7),
  estimated_minutes smallint check (estimated_minutes between 10 and 300),
  notes             text check (char_length(notes) <= 2000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint routine_days_position_uq unique (routine_id, position) deferrable initially deferred
);
create index routine_days_user_idx on public.routine_days (user_id);

create table public.routine_exercises (
  id               uuid primary key default gen_random_uuid(),
  routine_day_id   uuid not null references public.routine_days(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,   -- heredado por trigger
  exercise_id      uuid not null references public.exercises(id),
  position         smallint not null check (position >= 0),
  superset_group   smallint check (superset_group between 1 and 20),
  target_sets      smallint not null default 3 check (target_sets between 1 and 12),
  warmup_sets      smallint not null default 0 check (warmup_sets between 0 and 6),
  rep_min          smallint not null default 8 check (rep_min between 1 and 100),
  rep_max          smallint not null default 12 check (rep_max between 1 and 100),
  target_rir       numeric(3,1) check (target_rir between 0 and 6),
  rest_seconds     smallint not null default 120 check (rest_seconds between 10 and 900),
  tempo            text check (tempo ~ '^[0-9X]{4}$'),            -- '3010'
  notes            text check (char_length(notes) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint routine_exercises_reps_ck check (rep_min <= rep_max),
  constraint routine_exercises_position_uq unique (routine_day_id, position) deferrable initially deferred
);
create index routine_exercises_user_idx     on public.routine_exercises (user_id);
create index routine_exercises_exercise_idx on public.routine_exercises (exercise_id);

-- =============================================================================
-- ENTRENAMIENTOS (sesiones, ejercicios realizados, series)
-- Los IDs se generan en el cliente (UUID v4) para upserts idempotentes offline.
-- =============================================================================
create table public.workout_sessions (
  id                 uuid primary key,
  user_id            uuid not null references auth.users(id) on delete cascade default auth.uid(),
  routine_id         uuid references public.routines(id) on delete set null,
  routine_day_id     uuid references public.routine_days(id) on delete set null,
  mesocycle_id       uuid references public.mesocycles(id) on delete set null,
  name               text not null check (char_length(name) between 1 and 120),
  status             public.workout_status not null default 'in_progress',
  local_date         date not null,                       -- día calendario local del usuario
  started_at         timestamptz not null,
  ended_at           timestamptz,
  paused_seconds     integer not null default 0 check (paused_seconds >= 0),
  duration_seconds   integer check (duration_seconds >= 0),
  total_volume_kg    numeric(10,2),
  total_sets         smallint,
  working_sets       smallint,
  pr_count           smallint,
  perceived_exertion smallint check (perceived_exertion between 1 and 10),
  bodyweight_kg      numeric(5,2) check (bodyweight_kg between 25 and 350),
  notes              text check (char_length(notes) <= 4000),
  client_updated_at  timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint workout_sessions_end_ck check (ended_at is null or ended_at >= started_at)
);
create index workout_sessions_user_started_idx on public.workout_sessions (user_id, started_at desc);
create index workout_sessions_user_date_idx    on public.workout_sessions (user_id, local_date) where status = 'completed';
create index workout_sessions_routine_day_idx  on public.workout_sessions (routine_day_id) where routine_day_id is not null;
create index workout_sessions_routine_idx      on public.workout_sessions (routine_id) where routine_id is not null;
create index workout_sessions_mesocycle_idx    on public.workout_sessions (mesocycle_id) where mesocycle_id is not null;
create unique index workout_sessions_one_in_progress_uidx on public.workout_sessions (user_id) where status = 'in_progress';

create table public.workout_exercises (
  id                        uuid primary key,
  session_id                uuid not null references public.workout_sessions(id) on delete cascade,
  user_id                   uuid not null references auth.users(id) on delete cascade,  -- heredado
  exercise_id               uuid not null references public.exercises(id),
  routine_exercise_id       uuid references public.routine_exercises(id) on delete set null,
  replaced_from_exercise_id uuid references public.exercises(id),   -- intercambio en el momento
  position                  smallint not null check (position >= 0),
  superset_group            smallint check (superset_group between 1 and 20),
  rest_seconds              smallint check (rest_seconds between 10 and 900),
  notes                     text check (char_length(notes) <= 1000),
  client_updated_at         timestamptz not null default now(),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index workout_exercises_session_idx  on public.workout_exercises (session_id, position);
create index workout_exercises_user_ex_idx  on public.workout_exercises (user_id, exercise_id);
create index workout_exercises_routine_ex_idx on public.workout_exercises (routine_exercise_id) where routine_exercise_id is not null;
create index workout_exercises_exercise_idx on public.workout_exercises (exercise_id);
create index workout_exercises_replaced_idx on public.workout_exercises (replaced_from_exercise_id) where replaced_from_exercise_id is not null;

create table public.workout_sets (
  id                   uuid primary key,
  workout_exercise_id  uuid not null references public.workout_exercises(id) on delete cascade,
  session_id           uuid not null references public.workout_sessions(id) on delete cascade, -- heredado
  user_id              uuid not null references auth.users(id) on delete cascade,              -- heredado
  exercise_id          uuid not null references public.exercises(id),                          -- heredado
  set_index            smallint not null check (set_index >= 0),
  set_type             public.set_type not null default 'working',
  weight_kg            numeric(6,2) not null default 0 check (weight_kg between 0 and 1000),
  reps                 smallint not null default 0 check (reps between 0 and 200),
  rir                  numeric(3,1) check (rir between 0 and 10),
  target_rep_min       smallint,
  target_rep_max       smallint,
  is_completed         boolean not null default false,
  completed_at         timestamptz,
  rest_seconds_taken   smallint check (rest_seconds_taken >= 0),
  client_updated_at    timestamptz not null default now(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  volume_kg            numeric(10,2) generated always as (weight_kg * reps) stored,
  -- 1RM estimado (Epley). Solo es fiable hasta ~12 reps; se calcula siempre y se filtra al consultar.
  estimated_1rm        numeric(7,2) generated always as (
                         case when reps > 0 and weight_kg > 0
                              then round(weight_kg * (1 + reps / 30.0), 2) end
                       ) stored,
  constraint workout_sets_index_uq unique (workout_exercise_id, set_index) deferrable initially deferred
);
create index workout_sets_session_idx      on public.workout_sets (session_id);
create index workout_sets_user_ex_done_idx on public.workout_sets (user_id, exercise_id, completed_at desc) where is_completed;
create index workout_sets_exercise_idx     on public.workout_sets (exercise_id);

create table public.personal_records (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  exercise_id     uuid not null references public.exercises(id) on delete cascade,
  record_type     public.record_type not null,
  value           numeric(10,2) not null,
  previous_value  numeric(10,2),
  weight_kg       numeric(6,2),
  reps            smallint,
  set_id          uuid references public.workout_sets(id) on delete cascade,
  session_id      uuid references public.workout_sessions(id) on delete cascade,
  achieved_at     timestamptz not null,
  created_at      timestamptz not null default now(),
  constraint personal_records_set_type_uq unique (set_id, record_type)
);
create index personal_records_user_ex_type_idx on public.personal_records (user_id, exercise_id, record_type, achieved_at desc);
create index personal_records_session_idx on public.personal_records (session_id);
create index personal_records_exercise_idx on public.personal_records (exercise_id);

-- Respaldo en servidor del borrador del entreno activo (además del borrador local).
create table public.workout_drafts (
  user_id            uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  session_id         uuid not null,
  payload            jsonb not null,
  schema_version     smallint not null default 1,
  client_updated_at  timestamptz not null,
  updated_at         timestamptz not null default now(),
  constraint workout_drafts_payload_size_ck check (pg_column_size(payload) < 512000)
);

-- =============================================================================
-- COMPOSICIÓN CORPORAL
-- =============================================================================
create table public.body_weight_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade default auth.uid(),
  measured_at    timestamptz not null default now(),
  local_date     date not null,
  weight_kg      numeric(5,2) not null check (weight_kg between 25 and 350),
  body_fat_pct   numeric(4,1) check (body_fat_pct between 3 and 60),
  conditions     text check (conditions in ('fasted_morning', 'post_meal', 'post_workout', 'evening', 'other')),
  source         public.data_source not null default 'manual',
  notes          text check (char_length(notes) <= 500),
  created_at     timestamptz not null default now()
);
create index body_weight_logs_user_date_idx on public.body_weight_logs (user_id, local_date desc);

create table public.body_measurements (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade default auth.uid(),
  local_date     date not null,
  neck_cm        numeric(5,1) check (neck_cm between 20 and 80),
  shoulders_cm   numeric(5,1) check (shoulders_cm between 60 and 200),
  chest_cm       numeric(5,1) check (chest_cm between 50 and 200),
  waist_cm       numeric(5,1) check (waist_cm between 40 and 200),
  hips_cm        numeric(5,1) check (hips_cm between 50 and 200),
  arm_left_cm    numeric(4,1) check (arm_left_cm between 15 and 70),
  arm_right_cm   numeric(4,1) check (arm_right_cm between 15 and 70),
  forearm_cm     numeric(4,1) check (forearm_cm between 15 and 60),
  thigh_left_cm  numeric(4,1) check (thigh_left_cm between 25 and 100),
  thigh_right_cm numeric(4,1) check (thigh_right_cm between 25 and 100),
  calf_cm        numeric(4,1) check (calf_cm between 20 and 70),
  notes          text check (char_length(notes) <= 2000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint body_measurements_user_date_uq unique (user_id, local_date)
);

create table public.progress_photos (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade default auth.uid(),
  local_date     date not null,
  pose           text not null check (pose in ('front', 'side', 'back', 'other')),
  storage_path   text not null unique,              -- '<user_id>/<uuid>.jpg' en bucket progress-photos
  body_weight_kg numeric(5,2),
  notes          text check (char_length(notes) <= 1000),
  created_at     timestamptz not null default now()
);
create index progress_photos_user_date_idx on public.progress_photos (user_id, local_date desc);

-- =============================================================================
-- PASOS Y CARDIO
-- =============================================================================
create table public.daily_steps (
  user_id      uuid not null references auth.users(id) on delete cascade default auth.uid(),
  local_date   date not null,
  steps        integer not null check (steps between 0 and 200000),
  goal_steps   integer not null check (goal_steps between 1000 and 60000), -- snapshot de la meta de ese día
  distance_km  numeric(5,2) check (distance_km >= 0),
  source       public.data_source not null default 'manual',
  updated_at   timestamptz not null default now(),
  primary key (user_id, local_date)
);

create table public.cardio_sessions (
  id                 uuid primary key,                  -- generado en cliente (offline)
  user_id            uuid not null references auth.users(id) on delete cascade default auth.uid(),
  workout_session_id uuid references public.workout_sessions(id) on delete set null, -- cardio post-pesas
  cardio_type        public.cardio_type not null,
  intensity          public.cardio_intensity not null default 'moderate',
  local_date         date not null,
  started_at         timestamptz not null,
  duration_seconds   integer not null check (duration_seconds between 60 and 36000),
  distance_km        numeric(6,2) check (distance_km >= 0),
  speed_kmh          numeric(4,1) check (speed_kmh between 0 and 80),
  incline_pct        numeric(4,1) check (incline_pct between -10 and 40),
  resistance_level   smallint check (resistance_level between 0 and 40),
  avg_heart_rate     smallint check (avg_heart_rate between 40 and 230),
  rpe                smallint check (rpe between 1 and 10),
  calories_kcal      integer check (calories_kcal between 0 and 5000),
  calories_estimated boolean not null default true,
  source             public.data_source not null default 'manual',
  notes              text check (char_length(notes) <= 1000),
  client_updated_at  timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index cardio_sessions_user_date_idx on public.cardio_sessions (user_id, local_date desc);
create index cardio_sessions_workout_idx   on public.cardio_sessions (workout_session_id) where workout_session_id is not null;
