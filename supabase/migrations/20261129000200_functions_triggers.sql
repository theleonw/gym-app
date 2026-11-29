-- =============================================================================
-- 20261129000200_functions_triggers.sql
-- Triggers de integridad, alta de usuario, herencia de dueño, last-write-wins
-- para sincronización offline y motor de entitlements (planes / feature flags).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- updated_at automático
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'subscriptions', 'profiles', 'training_profiles', 'user_injuries', 'user_settings',
    'exercises', 'user_exercise_notes', 'mesocycles', 'routines', 'routine_days',
    'routine_exercises', 'workout_sessions', 'workout_exercises', 'workout_sets',
    'workout_drafts', 'body_measurements', 'daily_steps', 'cardio_sessions'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Last-write-wins para tablas que se sincronizan desde el cliente offline.
-- Si llega una escritura con client_updated_at más viejo que lo guardado,
-- se ignora (devuelve OLD = no-op). Evita que una cola atrasada pise datos nuevos.
-- -----------------------------------------------------------------------------
create or replace function private.reject_stale_client_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.client_updated_at < old.client_updated_at then
    return old;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['workout_sessions', 'workout_exercises', 'workout_sets', 'workout_drafts', 'cardio_sessions']
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.reject_stale_client_write()',
      t || '_reject_stale', t
    );
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Herencia de user_id (y columnas desnormalizadas) desde la fila padre.
-- El cliente no necesita enviar user_id en tablas hijas; además impide colgar
-- filas de un padre ajeno: si el padre no es visible (RLS), se rechaza.
-- -----------------------------------------------------------------------------
create or replace function private.routine_days_inherit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select r.user_id into new.user_id from public.routines r where r.id = new.routine_id;
  if new.user_id is null then
    raise exception 'parent_not_found: routine %', new.routine_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger routine_days_inherit
  before insert or update of routine_id on public.routine_days
  for each row execute function private.routine_days_inherit();

create or replace function private.routine_exercises_inherit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select d.user_id into new.user_id from public.routine_days d where d.id = new.routine_day_id;
  if new.user_id is null then
    raise exception 'parent_not_found: routine_day %', new.routine_day_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger routine_exercises_inherit
  before insert or update of routine_day_id on public.routine_exercises
  for each row execute function private.routine_exercises_inherit();

create or replace function private.workout_exercises_inherit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select s.user_id into new.user_id from public.workout_sessions s where s.id = new.session_id;
  if new.user_id is null then
    raise exception 'parent_not_found: workout_session %', new.session_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger workout_exercises_inherit
  before insert or update of session_id on public.workout_exercises
  for each row execute function private.workout_exercises_inherit();

create or replace function private.workout_sets_inherit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_parent record;
begin
  select we.user_id, we.session_id, we.exercise_id
    into v_parent
    from public.workout_exercises we
   where we.id = new.workout_exercise_id;

  if v_parent.user_id is null then
    raise exception 'parent_not_found: workout_exercise %', new.workout_exercise_id using errcode = '23503';
  end if;

  new.user_id     := v_parent.user_id;
  new.session_id  := v_parent.session_id;
  new.exercise_id := v_parent.exercise_id;

  if new.is_completed and new.completed_at is null then
    new.completed_at := now();
  elsif not new.is_completed then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger workout_sets_inherit
  before insert or update on public.workout_sets
  for each row execute function private.workout_sets_inherit();

-- Si se intercambia el ejercicio de un workout_exercise, sus series lo siguen.
create or replace function private.workout_exercises_propagate_exercise()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.workout_sets
     set exercise_id = new.exercise_id
   where workout_exercise_id = new.id;
  return null;
end;
$$;

create trigger workout_exercises_propagate_exercise
  after update of exercise_id on public.workout_exercises
  for each row
  when (old.exercise_id is distinct from new.exercise_id)
  execute function private.workout_exercises_propagate_exercise();

-- Meta de pasos del día: si el cliente no la manda, se toma de user_settings.
create or replace function private.daily_steps_default_goal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.goal_steps is null then
    select us.daily_steps_goal into new.goal_steps
      from public.user_settings us where us.user_id = new.user_id;
    new.goal_steps := coalesce(new.goal_steps, 10000);
  end if;
  return new;
end;
$$;

create trigger daily_steps_default_goal
  before insert on public.daily_steps
  for each row execute function private.daily_steps_default_goal();

-- -----------------------------------------------------------------------------
-- MOTOR DE ENTITLEMENTS
-- Prioridad: override de usuario vigente > feature del plan efectivo > deshabilitado.
-- -----------------------------------------------------------------------------
create or replace function private.effective_plan(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.plan_id
       from public.subscriptions s
      where s.user_id = p_user
        and s.status in ('active', 'trialing')
        and (s.current_period_end is null or s.current_period_end > now())),
    'free'
  );
$$;

create or replace function private.feature_usage(p_user uuid, p_feature text, p_period public.quota_period)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz    text;
  v_since timestamptz;
  v_task  public.ai_task;
  v_used  integer;
begin
  select coalesce(p.timezone, 'UTC') into v_tz from public.profiles p where p.id = p_user;
  v_tz := coalesce(v_tz, 'UTC');

  v_since := case
    when p_period = 'month' then (date_trunc('month', now() at time zone v_tz)) at time zone v_tz
    else '-infinity'::timestamptz
  end;

  v_task := case p_feature
    when 'ai_routine_generation' then 'generate_routine'::public.ai_task
    when 'ai_routine_adaptation' then 'adapt_routine'::public.ai_task
    when 'ai_exercise_swap'      then 'swap_exercise'::public.ai_task
    when 'ai_progression_analysis' then 'progression_analysis'::public.ai_task
    else null
  end;

  if v_task is not null then
    select count(*) into v_used
      from public.ai_generations g
     where g.user_id = p_user and g.task = v_task
       and g.status = 'succeeded' and g.created_at >= v_since;
  elsif p_feature = 'saved_routines' then
    select count(*) into v_used
      from public.routines r
     where r.user_id = p_user and r.archived_at is null;
  elsif p_feature = 'custom_exercises' then
    select count(*) into v_used
      from public.exercises e
     where e.owner_id = p_user and not e.is_archived;
  else
    v_used := 0;
  end if;

  return v_used;
end;
$$;

create or replace function private.entitlements_for(p_user uuid)
returns table (
  feature_key  text,
  kind         public.feature_kind,
  enabled      boolean,
  quota_limit  integer,
  quota_period public.quota_period,
  used         integer,
  remaining    integer,
  plan_id      text
)
language sql
stable
security definer
set search_path = ''
as $$
  with plan as (select private.effective_plan(p_user) as id),
  resolved as (
    select
      f.key,
      f.kind,
      coalesce(o.enabled, pf.enabled, false)                                     as enabled,
      case when o.feature_key is not null then o.quota_limit  else pf.quota_limit  end as quota_limit,
      case when o.feature_key is not null then o.quota_period else pf.quota_period end as quota_period
    from public.features f
    cross join plan
    left join public.plan_features pf
           on pf.plan_id = plan.id and pf.feature_key = f.key
    left join public.user_feature_overrides o
           on o.user_id = p_user and o.feature_key = f.key
          and (o.expires_at is null or o.expires_at > now())
  )
  select
    r.key,
    r.kind,
    r.enabled,
    r.quota_limit,
    r.quota_period,
    u.used,
    case when r.kind = 'quota' and r.quota_limit is not null
         then greatest(r.quota_limit - u.used, 0) end,
    (select id from plan)
  from resolved r
  cross join lateral (
    select case when r.kind = 'quota' and r.enabled
                then private.feature_usage(p_user, r.key, coalesce(r.quota_period, 'lifetime'))
                else 0 end as used
  ) u;
$$;

-- Lanza excepción legible si la feature no está disponible o no quedan usos.
create or replace function private.assert_feature(p_user uuid, p_feature text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v record;
begin
  select * into v from private.entitlements_for(p_user) e where e.feature_key = p_feature;
  if not found then
    raise exception 'unknown_feature:%', p_feature using errcode = 'P0001';
  end if;
  if not v.enabled then
    raise exception 'feature_disabled:%', p_feature using errcode = 'P0001',
      hint = 'Requiere un plan superior';
  end if;
  if v.kind = 'quota' and v.quota_limit is not null and v.used >= v.quota_limit then
    raise exception 'feature_limit_reached:%', p_feature using errcode = 'P0001',
      detail = format('used=%s limit=%s period=%s', v.used, v.quota_limit, v.quota_period);
  end if;
end;
$$;

-- Límite de rutinas guardadas y de ejercicios propios aplicado en la BD.
create or replace function private.enforce_routine_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.archived_at is null then
    perform private.assert_feature(new.user_id, 'saved_routines');
  end if;
  return new;
end;
$$;

create trigger routines_enforce_quota
  before insert on public.routines
  for each row execute function private.enforce_routine_quota();

create or replace function private.enforce_custom_exercise_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_id is not null then
    perform private.assert_feature(new.owner_id, 'custom_exercises');
  end if;
  return new;
end;
$$;

create trigger exercises_enforce_custom_quota
  before insert on public.exercises
  for each row execute function private.enforce_custom_exercise_quota();

-- -----------------------------------------------------------------------------
-- Alta de usuario: crea perfil, ajustes, perfil de entrenamiento y plan free.
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;

  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.training_profiles (user_id) values (new.id) on conflict do nothing;
  insert into public.subscriptions (user_id, plan_id, status, provider)
  values (new.id, 'free', 'active', 'manual') on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- Administración: asignar un plan por email (solo desde el SQL Editor / service_role).
--   select private.grant_plan('tu-correo@ejemplo.com', 'founder');
-- -----------------------------------------------------------------------------
create or replace function private.grant_plan(p_email text, p_plan text, p_until timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = lower(p_email);
  if v_user is null then
    raise exception 'user_not_found:%', p_email;
  end if;
  if not exists (select 1 from public.plans where id = p_plan) then
    raise exception 'plan_not_found:%', p_plan;
  end if;

  insert into public.subscriptions (user_id, plan_id, status, provider, current_period_start, current_period_end)
  values (v_user, p_plan, 'active', 'manual', now(), p_until)
  on conflict (user_id) do update
     set plan_id = excluded.plan_id,
         status = 'active',
         provider = 'manual',
         current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end,
         cancel_at_period_end = false;
  return v_user;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
