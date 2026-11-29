-- =============================================================================
-- 20261129000400_rpc_views.sql
-- Funciones RPC (llamables con supabase.rpc) y vistas de estadísticas.
-- Todas las vistas usan security_invoker = true para respetar RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- ENTITLEMENTS (consumidos por el hook useFeature() del frontend)
-- -----------------------------------------------------------------------------
create or replace function public.get_my_entitlements()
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
  select * from private.entitlements_for((select auth.uid()));
$$;

create or replace function public.has_feature(p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select e.enabled and (e.kind = 'boolean' or e.quota_limit is null or e.used < e.quota_limit)
       from private.entitlements_for((select auth.uid())) e
      where e.feature_key = p_feature),
    false);
$$;

create or replace function public.is_premium()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_premium from public.plans p where p.id = private.effective_plan((select auth.uid()))),
    false);
$$;

-- Usada por las Edge Functions de IA (con el JWT del usuario) ANTES de llamar al LLM.
create or replace function public.assert_feature_available(p_feature text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  perform private.assert_feature((select auth.uid()), p_feature);
end;
$$;

-- -----------------------------------------------------------------------------
-- RUTINAS
-- -----------------------------------------------------------------------------
-- Guarda una rutina completa (días + ejercicios) en UNA transacción.
-- Lo usan el generador IA (tras validar el JSON) y el editor al "guardar como nueva".
-- Payload:
-- {
--   "name": "Recomp 5 días", "description": "...", "source": "ai",
--   "mesocycle_id": null, "parent_routine_id": null, "ai_generation_id": "uuid",
--   "activate": true, "is_template": false,
--   "days": [
--     { "name": "Push A", "focus": "Pecho/hombro", "weekday": 1, "estimated_minutes": 85, "notes": "...",
--       "exercises": [
--         { "exercise_id": "uuid", "target_sets": 4, "warmup_sets": 2, "rep_min": 6, "rep_max": 8,
--           "target_rir": 2, "rest_seconds": 150, "tempo": "3010", "superset_group": null, "notes": "..." }
--       ] }
--   ]
-- }
create or replace function public.save_routine(p_payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user       uuid := (select auth.uid());
  v_routine_id uuid;
  v_day_id     uuid;
  v_day        jsonb;
  v_ex         jsonb;
  v_day_pos    integer := 0;
  v_ex_pos     integer;
  v_activate   boolean := coalesce((p_payload ->> 'activate')::boolean, false);
  v_parent     uuid := nullif(p_payload ->> 'parent_routine_id', '')::uuid;
  v_version    integer := 1;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_payload -> 'days') is distinct from 'array'
     or jsonb_array_length(p_payload -> 'days') = 0 then
    raise exception 'invalid_payload: days must be a non-empty array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload -> 'days') > 7 then
    raise exception 'invalid_payload: max 7 days' using errcode = '22023';
  end if;

  if v_parent is not null then
    select r.version + 1 into v_version from public.routines r where r.id = v_parent;
    if v_version is null then
      raise exception 'parent_not_found:%', v_parent using errcode = '23503';
    end if;
  end if;

  if v_activate then
    update public.routines set is_active = false
     where user_id = v_user and is_active;
  end if;

  insert into public.routines (user_id, mesocycle_id, parent_routine_id, ai_generation_id,
                               name, description, source, is_active, is_template, version)
  values (
    v_user,
    nullif(p_payload ->> 'mesocycle_id', '')::uuid,
    v_parent,
    nullif(p_payload ->> 'ai_generation_id', '')::uuid,
    coalesce(nullif(trim(p_payload ->> 'name'), ''), 'Rutina sin nombre'),
    p_payload ->> 'description',
    coalesce((p_payload ->> 'source')::public.routine_source, 'manual'),
    v_activate,
    coalesce((p_payload ->> 'is_template')::boolean, false),
    v_version
  )
  returning id into v_routine_id;

  for v_day in select * from jsonb_array_elements(p_payload -> 'days')
  loop
    if jsonb_typeof(v_day -> 'exercises') is distinct from 'array' then
      raise exception 'invalid_payload: day % has no exercises array', v_day_pos using errcode = '22023';
    end if;

    insert into public.routine_days (routine_id, user_id, position, name, focus, weekday, estimated_minutes, notes)
    values (
      v_routine_id, v_user, v_day_pos,
      coalesce(nullif(trim(v_day ->> 'name'), ''), 'Día ' || (v_day_pos + 1)),
      v_day ->> 'focus',
      (v_day ->> 'weekday')::smallint,
      (v_day ->> 'estimated_minutes')::smallint,
      v_day ->> 'notes'
    )
    returning id into v_day_id;

    v_ex_pos := 0;
    for v_ex in select * from jsonb_array_elements(v_day -> 'exercises')
    loop
      insert into public.routine_exercises (
        routine_day_id, user_id, exercise_id, position, superset_group, target_sets, warmup_sets,
        rep_min, rep_max, target_rir, rest_seconds, tempo, notes)
      values (
        v_day_id, v_user,
        (v_ex ->> 'exercise_id')::uuid,
        v_ex_pos,
        (v_ex ->> 'superset_group')::smallint,
        coalesce((v_ex ->> 'target_sets')::smallint, 3),
        coalesce((v_ex ->> 'warmup_sets')::smallint, 0),
        coalesce((v_ex ->> 'rep_min')::smallint, 8),
        coalesce((v_ex ->> 'rep_max')::smallint, 12),
        (v_ex ->> 'target_rir')::numeric,
        coalesce((v_ex ->> 'rest_seconds')::smallint, 120),
        nullif(v_ex ->> 'tempo', ''),
        v_ex ->> 'notes'
      );
      v_ex_pos := v_ex_pos + 1;
    end loop;

    v_day_pos := v_day_pos + 1;
  end loop;

  return v_routine_id;
end;
$$;

create or replace function public.activate_routine(p_routine_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.routines where id = p_routine_id and archived_at is null) then
    raise exception 'routine_not_found:%', p_routine_id using errcode = 'P0002';
  end if;
  update public.routines set is_active = false
   where user_id = (select auth.uid()) and is_active and id <> p_routine_id;
  update public.routines set is_active = true where id = p_routine_id;
end;
$$;

-- Duplica una rutina completa (para plantillas o "nueva versión manual").
create or replace function public.duplicate_routine(p_routine_id uuid, p_name text default null, p_as_template boolean default false)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_src    public.routines;
  v_new_id uuid;
  v_day    public.routine_days;
  v_new_day uuid;
begin
  select * into v_src from public.routines where id = p_routine_id;
  if not found then
    raise exception 'routine_not_found:%', p_routine_id using errcode = 'P0002';
  end if;

  insert into public.routines (user_id, mesocycle_id, parent_routine_id, name, description, source, is_template, version)
  values (v_src.user_id, v_src.mesocycle_id, v_src.id,
          coalesce(nullif(trim(p_name), ''), v_src.name || ' (copia)'),
          v_src.description, case when p_as_template then 'template'::public.routine_source else v_src.source end,
          p_as_template, 1)
  returning id into v_new_id;

  for v_day in select * from public.routine_days where routine_id = v_src.id order by position
  loop
    insert into public.routine_days (routine_id, user_id, position, name, focus, weekday, estimated_minutes, notes)
    values (v_new_id, v_day.user_id, v_day.position, v_day.name, v_day.focus, v_day.weekday, v_day.estimated_minutes, v_day.notes)
    returning id into v_new_day;

    insert into public.routine_exercises (routine_day_id, user_id, exercise_id, position, superset_group, target_sets,
                                          warmup_sets, rep_min, rep_max, target_rir, rest_seconds, tempo, notes)
    select v_new_day, re.user_id, re.exercise_id, re.position, re.superset_group, re.target_sets,
           re.warmup_sets, re.rep_min, re.rep_max, re.target_rir, re.rest_seconds, re.tempo, re.notes
      from public.routine_exercises re
     where re.routine_day_id = v_day.id;
  end loop;

  return v_new_id;
end;
$$;

-- Duplica un día dentro de la misma rutina (al final) o hacia otra rutina propia.
create or replace function public.duplicate_routine_day(p_day_id uuid, p_target_routine_id uuid default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_src     public.routine_days;
  v_target  uuid;
  v_pos     smallint;
  v_new_day uuid;
begin
  select * into v_src from public.routine_days where id = p_day_id;
  if not found then
    raise exception 'routine_day_not_found:%', p_day_id using errcode = 'P0002';
  end if;
  v_target := coalesce(p_target_routine_id, v_src.routine_id);

  select coalesce(max(position) + 1, 0) into v_pos from public.routine_days where routine_id = v_target;

  insert into public.routine_days (routine_id, user_id, position, name, focus, weekday, estimated_minutes, notes)
  values (v_target, v_src.user_id, v_pos, v_src.name || ' (copia)', v_src.focus, null, v_src.estimated_minutes, v_src.notes)
  returning id into v_new_day;

  insert into public.routine_exercises (routine_day_id, user_id, exercise_id, position, superset_group, target_sets,
                                        warmup_sets, rep_min, rep_max, target_rir, rest_seconds, tempo, notes)
  select v_new_day, re.user_id, re.exercise_id, re.position, re.superset_group, re.target_sets,
         re.warmup_sets, re.rep_min, re.rep_max, re.target_rir, re.rest_seconds, re.tempo, re.notes
    from public.routine_exercises re
   where re.routine_day_id = p_day_id;

  update public.routines set updated_at = now() where id = v_target;
  return v_new_day;
end;
$$;

-- Reordena ejercicios de un día atómicamente (drag & drop del editor).
create or replace function public.reorder_routine_exercises(p_day_id uuid, p_ordered_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.routine_exercises where routine_day_id = p_day_id;
  if v_count <> coalesce(array_length(p_ordered_ids, 1), 0)
     or exists (select 1 from public.routine_exercises re
                 where re.routine_day_id = p_day_id and not (re.id = any (p_ordered_ids))) then
    raise exception 'invalid_order: ids do not match the day exercises' using errcode = '22023';
  end if;

  -- La constraint de posición es DEFERRABLE: se valida al final de la transacción.
  update public.routine_exercises re
     set position = o.ord - 1
    from unnest(p_ordered_ids) with ordinality as o(id, ord)
   where re.id = o.id and re.routine_day_id = p_day_id;
end;
$$;

-- Reordena días de una rutina.
create or replace function public.reorder_routine_days(p_routine_id uuid, p_ordered_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.routine_days where routine_id = p_routine_id;
  if v_count <> coalesce(array_length(p_ordered_ids, 1), 0)
     or exists (select 1 from public.routine_days d
                 where d.routine_id = p_routine_id and not (d.id = any (p_ordered_ids))) then
    raise exception 'invalid_order: ids do not match the routine days' using errcode = '22023';
  end if;

  update public.routine_days d
     set position = o.ord - 1
    from unnest(p_ordered_ids) with ordinality as o(id, ord)
   where d.id = o.id and d.routine_id = p_routine_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- EJERCICIOS: alternativas para intercambio rápido en el gym
-- Puntaje: mismo patrón (+3), músculos primarios compartidos (+2 c/u),
-- equipamiento disponible (+2 / -5), equipamiento estándar (+1).
-- Excluye patrones/ejercicios marcados en lesiones activas.
-- -----------------------------------------------------------------------------
create or replace function public.suggest_exercise_alternatives(p_exercise_id uuid, p_limit integer default 8)
returns table (
  exercise_id         uuid,
  name_es             text,
  movement_pattern    public.movement_pattern,
  thumbnail_url       text,
  score               integer,
  same_pattern        boolean,
  shared_primary      integer,
  equipment_available boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with target as (
    select e.id, e.movement_pattern from public.exercises e where e.id = p_exercise_id
  ),
  target_primary as (
    select em.muscle_key from public.exercise_muscles em
     where em.exercise_id = p_exercise_id and em.role = 'primary'
  ),
  my_equipment as (
    select ue.equipment_key from public.user_equipment ue where ue.user_id = (select auth.uid())
  ),
  injuries as (
    select coalesce(array_agg(distinct p) filter (where p is not null), '{}') as patterns,
           coalesce(array_agg(distinct x) filter (where x is not null), '{}') as exercise_ids
      from public.user_injuries i
      left join lateral unnest(i.avoid_patterns) p on true
      left join lateral unnest(i.avoid_exercise_ids) x on true
     where i.user_id = (select auth.uid()) and i.is_active
  ),
  candidates as (
    select
      e.id,
      e.name_es,
      e.movement_pattern,
      e.thumbnail_url,
      e.movement_pattern = t.movement_pattern as same_pattern,
      (select count(*)::integer from public.exercise_muscles em
        where em.exercise_id = e.id and em.role = 'primary'
          and em.muscle_key in (select muscle_key from target_primary)) as shared_primary,
      (not exists (select 1 from my_equipment)
        or not exists (select 1 from public.exercise_equipment ee
                        where ee.exercise_id = e.id
                          and ee.equipment_key not in (select equipment_key from my_equipment))) as equipment_available,
      not exists (select 1 from public.exercise_equipment ee
                    join public.equipment eq on eq.key = ee.equipment_key
                   where ee.exercise_id = e.id and not eq.is_standard) as all_standard
    from public.exercises e
    cross join target t
    cross join injuries inj
    where e.id <> t.id
      and not e.is_archived
      and not (e.movement_pattern = any (inj.patterns))
      and not (e.id = any (inj.exercise_ids))
  )
  select c.id, c.name_es, c.movement_pattern, c.thumbnail_url,
         (case when c.same_pattern then 3 else 0 end
          + c.shared_primary * 2
          + case when c.equipment_available then 2 else -5 end
          + case when c.all_standard then 1 else 0 end) as score,
         c.same_pattern, c.shared_primary, c.equipment_available
    from candidates c
   where c.shared_primary > 0
   order by score desc, c.name_es
   limit greatest(1, least(p_limit, 30));
$$;

-- -----------------------------------------------------------------------------
-- SOBRECARGA PROGRESIVA: última sesión completada de cada ejercicio
-- -----------------------------------------------------------------------------
create or replace function public.get_last_performance(p_exercise_ids uuid[], p_exclude_session uuid default null)
returns table (
  exercise_id   uuid,
  session_id    uuid,
  performed_on  date,
  set_index     smallint,
  set_type      public.set_type,
  weight_kg     numeric,
  reps          smallint,
  rir           numeric,
  estimated_1rm numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select ex.id, ls.session_id, ls.local_date, s.set_index, s.set_type, s.weight_kg, s.reps, s.rir, s.estimated_1rm
    from unnest(p_exercise_ids) as ex(id)
    cross join lateral (
      select ws.id as session_id, ws.local_date
        from public.workout_sets s2
        join public.workout_sessions ws on ws.id = s2.session_id
       where s2.user_id = (select auth.uid())
         and s2.exercise_id = ex.id
         and s2.is_completed
         and ws.status = 'completed'
         and (p_exclude_session is null or ws.id <> p_exclude_session)
       order by s2.completed_at desc
       limit 1
    ) ls
    join public.workout_sets s
      on s.session_id = ls.session_id and s.exercise_id = ex.id and s.is_completed
   order by ex.id, s.set_index;
$$;

-- Mejores marcas históricas por ejercicio (para mostrar "PR actual" en el player).
create or replace function public.get_exercise_bests(p_exercise_ids uuid[])
returns table (
  exercise_id    uuid,
  best_weight_kg numeric,
  best_e1rm      numeric,
  best_set_volume numeric,
  sessions_count integer,
  last_performed date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.exercise_id,
         max(s.weight_kg),
         max(s.estimated_1rm) filter (where s.reps <= 12),
         max(s.volume_kg),
         count(distinct s.session_id)::integer,
         max(ws.local_date)
    from public.workout_sets s
    join public.workout_sessions ws on ws.id = s.session_id
   where s.user_id = (select auth.uid())
     and s.exercise_id = any (p_exercise_ids)
     and s.is_completed and s.set_type <> 'warmup' and s.reps > 0
     and ws.status = 'completed'
   group by s.exercise_id;
$$;

-- -----------------------------------------------------------------------------
-- CIERRE DE ENTRENO: totales + detección de PRs. Idempotente.
-- SECURITY DEFINER porque escribe personal_records (solo lectura para el cliente);
-- valida que la sesión pertenezca a auth.uid().
-- -----------------------------------------------------------------------------
create or replace function public.finalize_workout_session(p_session_id uuid, p_ended_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := (select auth.uid());
  v_session public.workout_sessions;
  v_ended   timestamptz;
  v_volume  numeric(10,2);
  v_sets    integer;
  v_working integer;
  v_prs     integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_session from public.workout_sessions where id = p_session_id for update;
  if not found or v_session.user_id <> v_user then
    raise exception 'session_not_found:%', p_session_id using errcode = 'P0002';
  end if;

  if v_session.status = 'in_progress' then
    v_ended := greatest(coalesce(p_ended_at, now()), v_session.started_at);

    select coalesce(sum(s.volume_kg) filter (where s.set_type <> 'warmup'), 0),
           count(*),
           count(*) filter (where s.set_type <> 'warmup')
      into v_volume, v_sets, v_working
      from public.workout_sets s
     where s.session_id = p_session_id and s.is_completed;

    -- Detección de PRs contra el historial previo (requiere historial: la primera vez es la línea base).
    with session_sets as (
      select s.id as set_id, s.exercise_id, s.weight_kg, s.reps, s.estimated_1rm, s.volume_kg,
             coalesce(s.completed_at, v_ended) as completed_at
        from public.workout_sets s
       where s.session_id = p_session_id and s.is_completed
         and s.set_type <> 'warmup' and s.weight_kg > 0 and s.reps > 0
    ),
    history as (
      select s.exercise_id, s.weight_kg, s.reps, s.estimated_1rm, s.volume_kg
        from public.workout_sets s
        join public.workout_sessions ws on ws.id = s.session_id
       where s.user_id = v_user and ws.status = 'completed' and ws.id <> p_session_id
         and s.is_completed and s.set_type <> 'warmup' and s.weight_kg > 0 and s.reps > 0
         and s.exercise_id in (select exercise_id from session_sets)
    ),
    hist_best as (
      select h.exercise_id,
             max(h.weight_kg) as max_weight,
             max(h.estimated_1rm) filter (where h.reps <= 12) as max_e1rm,
             max(h.volume_kg) as max_volume
        from history h group by h.exercise_id
    ),
    best_weight as (
      select distinct on (exercise_id) * from session_sets
       order by exercise_id, weight_kg desc, reps desc
    ),
    best_e1rm as (
      select distinct on (exercise_id) * from session_sets where reps <= 12
       order by exercise_id, estimated_1rm desc
    ),
    best_volume as (
      select distinct on (exercise_id) * from session_sets
       order by exercise_id, volume_kg desc
    ),
    best_reps as (
      -- más reps que nunca a un peso igual o mayor que cualquiera usado antes con esas reps
      select distinct on (ss.exercise_id) ss.*, prev.max_reps
        from session_sets ss
        cross join lateral (
          select max(h.reps) as max_reps from history h
           where h.exercise_id = ss.exercise_id and h.weight_kg >= ss.weight_kg
        ) prev
       where prev.max_reps is not null and ss.reps > prev.max_reps
       order by ss.exercise_id, ss.weight_kg desc, ss.reps desc
    ),
    candidates as (
      select b.exercise_id, 'max_weight'::public.record_type as rt, b.weight_kg as value, hb.max_weight as prev,
             b.weight_kg, b.reps, b.set_id, b.completed_at
        from best_weight b join hist_best hb using (exercise_id)
       where b.weight_kg > hb.max_weight
      union all
      select b.exercise_id, 'max_e1rm', b.estimated_1rm, hb.max_e1rm, b.weight_kg, b.reps, b.set_id, b.completed_at
        from best_e1rm b join hist_best hb using (exercise_id)
       where hb.max_e1rm is not null and b.estimated_1rm > hb.max_e1rm
      union all
      select b.exercise_id, 'max_set_volume', b.volume_kg, hb.max_volume, b.weight_kg, b.reps, b.set_id, b.completed_at
        from best_volume b join hist_best hb using (exercise_id)
       where b.volume_kg > hb.max_volume
      union all
      select b.exercise_id, 'max_reps_at_weight', b.reps, b.max_reps, b.weight_kg, b.reps, b.set_id, b.completed_at
        from best_reps b
    )
    insert into public.personal_records (user_id, exercise_id, record_type, value, previous_value,
                                         weight_kg, reps, set_id, session_id, achieved_at)
    select v_user, c.exercise_id, c.rt, c.value, c.prev, c.weight_kg, c.reps, c.set_id, p_session_id, c.completed_at
      from candidates c
    on conflict (set_id, record_type) do nothing;

    select count(*) into v_prs from public.personal_records where session_id = p_session_id;

    update public.workout_sessions
       set status           = 'completed',
           ended_at         = v_ended,
           duration_seconds = greatest(0, extract(epoch from (v_ended - started_at))::integer - paused_seconds),
           total_volume_kg  = v_volume,
           total_sets       = v_sets,
           working_sets     = v_working,
           pr_count         = v_prs,
           client_updated_at = greatest(client_updated_at, now())
     where id = p_session_id;

    delete from public.workout_drafts where user_id = v_user and session_id = p_session_id;
  elsif v_session.status = 'abandoned' then
    raise exception 'session_abandoned:%', p_session_id using errcode = 'P0001';
  end if;

  -- Resumen (también se devuelve en llamadas repetidas: idempotente).
  return (
    select jsonb_build_object(
      'session_id',       ws.id,
      'name',             ws.name,
      'local_date',       ws.local_date,
      'started_at',       ws.started_at,
      'ended_at',         ws.ended_at,
      'duration_seconds', ws.duration_seconds,
      'total_volume_kg',  ws.total_volume_kg,
      'total_sets',       ws.total_sets,
      'working_sets',     ws.working_sets,
      'pr_count',         ws.pr_count,
      'exercises', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'exercise_id', we.exercise_id,
                 'name_es', e.name_es,
                 'sets_completed', agg.sets_completed,
                 'volume_kg', agg.volume_kg,
                 'top_weight_kg', agg.top_weight,
                 'best_e1rm', agg.best_e1rm) order by we.position)
          from public.workout_exercises we
          join public.exercises e on e.id = we.exercise_id
          cross join lateral (
            select count(*) filter (where s.is_completed and s.set_type <> 'warmup') as sets_completed,
                   coalesce(sum(s.volume_kg) filter (where s.is_completed and s.set_type <> 'warmup'), 0) as volume_kg,
                   max(s.weight_kg) filter (where s.is_completed and s.set_type <> 'warmup') as top_weight,
                   max(s.estimated_1rm) filter (where s.is_completed and s.set_type <> 'warmup' and s.reps <= 12) as best_e1rm
              from public.workout_sets s where s.workout_exercise_id = we.id
          ) agg
         where we.session_id = ws.id), '[]'::jsonb),
      'personal_records', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'exercise_id', pr.exercise_id,
                 'name_es', e.name_es,
                 'record_type', pr.record_type,
                 'value', pr.value,
                 'previous_value', pr.previous_value,
                 'weight_kg', pr.weight_kg,
                 'reps', pr.reps) order by e.name_es, pr.record_type)
          from public.personal_records pr
          join public.exercises e on e.id = pr.exercise_id
         where pr.session_id = ws.id), '[]'::jsonb)
    )
    from public.workout_sessions ws where ws.id = p_session_id
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- CONSTANCIA: rachas de entreno (semanas cumpliendo days_per_week) y de pasos
-- p_today = fecha local del cliente (evita desfases de zona horaria).
-- -----------------------------------------------------------------------------
create or replace function public.get_streaks(p_today date default current_date)
returns table (
  training_current_weeks integer,
  training_best_weeks    integer,
  training_sessions_this_week integer,
  training_target_per_week integer,
  steps_current_days     integer,
  steps_best_days        integer,
  steps_today            integer,
  steps_goal_today       integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as uid),
  target as (
    select coalesce((select tp.days_per_week from public.training_profiles tp, me where tp.user_id = me.uid), 3)::integer as per_week
  ),
  weeks as (
    select date_trunc('week', ws.local_date)::date as wk, count(distinct ws.local_date) as n
      from public.workout_sessions ws, me
     where ws.user_id = me.uid and ws.status = 'completed'
     group by 1
  ),
  good_weeks as (
    select wk, wk - (row_number() over (order by wk) * 7)::integer as grp
      from weeks, target where n >= target.per_week
  ),
  week_islands as (
    select max(wk) as last_wk, count(*)::integer as len from good_weeks group by grp
  ),
  good_days as (
    select ds.local_date, ds.local_date - (row_number() over (order by ds.local_date))::integer as grp
      from public.daily_steps ds, me
     where ds.user_id = me.uid and ds.steps >= ds.goal_steps
  ),
  day_islands as (
    select max(local_date) as last_day, count(*)::integer as len from good_days group by grp
  ),
  this_week as (select date_trunc('week', p_today)::date as wk)
  select
    -- La semana en curso no rompe la racha: cuenta si la anterior se cumplió.
    coalesce((select wi.len from week_islands wi, this_week tw
               where wi.last_wk >= tw.wk - 7 order by wi.last_wk desc limit 1), 0),
    coalesce((select max(len) from week_islands), 0),
    coalesce((select w.n::integer from weeks w, this_week tw where w.wk = tw.wk), 0),
    (select per_week from target),
    coalesce((select di.len from day_islands di
               where di.last_day >= p_today - 1 order by di.last_day desc limit 1), 0),
    coalesce((select max(len) from day_islands), 0),
    coalesce((select ds.steps from public.daily_steps ds, me where ds.user_id = me.uid and ds.local_date = p_today), 0),
    coalesce((select ds.goal_steps from public.daily_steps ds, me where ds.user_id = me.uid and ds.local_date = p_today),
             (select us.daily_steps_goal from public.user_settings us, me where us.user_id = me.uid), 10000);
$$;

-- Resumen semanal unificado (pesas + cardio + pasos + peso) para el dashboard y comparativas.
create or replace function public.get_weekly_summary(p_weeks integer default 12, p_today date default current_date)
returns table (
  week_start          date,
  sessions            integer,
  training_minutes    integer,
  working_sets        integer,
  total_volume_kg     numeric,
  prs                 integer,
  cardio_sessions     integer,
  cardio_minutes      integer,
  cardio_kcal         integer,
  avg_steps           integer,
  step_goal_days      integer,
  logged_step_days    integer,
  avg_bodyweight_kg   numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as uid),
  wk as (
    select generate_series(
             date_trunc('week', p_today)::date - (greatest(1, least(p_weeks, 104)) - 1) * 7,
             date_trunc('week', p_today)::date,
             interval '7 days')::date as week_start
  )
  select
    wk.week_start,
    coalesce(t.sessions, 0),
    coalesce(t.minutes, 0),
    coalesce(t.working_sets, 0),
    coalesce(t.volume, 0),
    coalesce(t.prs, 0),
    coalesce(c.sessions, 0),
    coalesce(c.minutes, 0),
    coalesce(c.kcal, 0),
    s.avg_steps,
    coalesce(s.goal_days, 0),
    coalesce(s.logged_days, 0),
    b.avg_weight
  from wk
  left join lateral (
    select count(*)::integer as sessions,
           (sum(ws.duration_seconds) / 60)::integer as minutes,
           sum(ws.working_sets)::integer as working_sets,
           sum(ws.total_volume_kg) as volume,
           sum(ws.pr_count)::integer as prs
      from public.workout_sessions ws, me
     where ws.user_id = me.uid and ws.status = 'completed'
       and ws.local_date >= wk.week_start and ws.local_date < wk.week_start + 7
  ) t on true
  left join lateral (
    select count(*)::integer as sessions,
           (sum(cs.duration_seconds) / 60)::integer as minutes,
           sum(cs.calories_kcal)::integer as kcal
      from public.cardio_sessions cs, me
     where cs.user_id = me.uid
       and cs.local_date >= wk.week_start and cs.local_date < wk.week_start + 7
  ) c on true
  left join lateral (
    select round(avg(ds.steps))::integer as avg_steps,
           count(*) filter (where ds.steps >= ds.goal_steps)::integer as goal_days,
           count(*)::integer as logged_days
      from public.daily_steps ds, me
     where ds.user_id = me.uid
       and ds.local_date >= wk.week_start and ds.local_date < wk.week_start + 7
  ) s on true
  left join lateral (
    select round(avg(bw.weight_kg), 2) as avg_weight
      from public.body_weight_logs bw, me
     where bw.user_id = me.uid
       and bw.local_date >= wk.week_start and bw.local_date < wk.week_start + 7
  ) b on true
  order by wk.week_start;
$$;

-- -----------------------------------------------------------------------------
-- VISTAS DE ESTADÍSTICAS (security_invoker: respetan RLS del usuario)
-- -----------------------------------------------------------------------------

-- Peso corporal: promedio diario + media móvil de 7 días (suaviza agua/glucógeno).
create view public.v_bodyweight_trend
with (security_invoker = true) as
with daily as (
  select user_id, local_date, round(avg(weight_kg), 2) as weight_kg, count(*)::integer as readings
    from public.body_weight_logs
   group by user_id, local_date
)
select
  d.user_id,
  d.local_date,
  d.weight_kg,
  d.readings,
  round(avg(d.weight_kg) over w7, 2)  as avg_7d,
  count(*) over w7                    as readings_7d,
  round(avg(d.weight_kg) over w7 - avg(d.weight_kg) over w7_prev, 2) as delta_vs_prev_7d
from daily d
window
  w7      as (partition by d.user_id order by d.local_date range between interval '6 days' preceding and current row),
  w7_prev as (partition by d.user_id order by d.local_date range between interval '13 days' preceding and interval '7 days' preceding);

-- Series efectivas y volumen por grupo muscular y semana.
-- Primario cuenta 1 serie, secundario 0.5 (convención habitual de "series fraccionales").
create view public.v_weekly_muscle_volume
with (security_invoker = true) as
select
  s.user_id,
  date_trunc('week', ws.local_date)::date as week_start,
  em.muscle_key,
  sum(case when em.role = 'primary' then 1.0 else 0.5 end)        as effective_sets,
  count(*) filter (where em.role = 'primary')::integer            as direct_sets,
  round(sum(s.volume_kg * case when em.role = 'primary' then 1.0 else 0.5 end), 2) as weighted_volume_kg
from public.workout_sets s
join public.workout_sessions ws on ws.id = s.session_id and ws.status = 'completed'
join public.exercise_muscles em on em.exercise_id = s.exercise_id
where s.is_completed and s.set_type <> 'warmup'
group by s.user_id, date_trunc('week', ws.local_date)::date, em.muscle_key;

-- Progresión por ejercicio y sesión (gráfica de cargas de ejercicios clave).
create view public.v_exercise_progress
with (security_invoker = true) as
select
  s.user_id,
  s.exercise_id,
  ws.id         as session_id,
  ws.local_date,
  max(s.weight_kg)                                         as top_weight_kg,
  max(s.estimated_1rm) filter (where s.reps <= 12)         as best_e1rm,
  sum(s.volume_kg)                                         as volume_kg,
  count(*)::integer                                        as working_sets,
  sum(s.reps)::integer                                     as total_reps
from public.workout_sets s
join public.workout_sessions ws on ws.id = s.session_id and ws.status = 'completed'
where s.is_completed and s.set_type <> 'warmup'
group by s.user_id, s.exercise_id, ws.id, ws.local_date;

-- Calendario: un registro por día con lo que se hizo (pesas, cardio, pasos, peso).
create view public.v_activity_calendar
with (security_invoker = true) as
with days as (
  select user_id, local_date from public.workout_sessions where status = 'completed'
  union select user_id, local_date from public.cardio_sessions
  union select user_id, local_date from public.daily_steps
  union select user_id, local_date from public.body_weight_logs
)
select
  d.user_id,
  d.local_date,
  (select count(*)::integer from public.workout_sessions ws
    where ws.user_id = d.user_id and ws.local_date = d.local_date and ws.status = 'completed') as workouts,
  (select coalesce(sum(ws.total_volume_kg), 0) from public.workout_sessions ws
    where ws.user_id = d.user_id and ws.local_date = d.local_date and ws.status = 'completed') as volume_kg,
  (select coalesce(sum(ws.pr_count), 0)::integer from public.workout_sessions ws
    where ws.user_id = d.user_id and ws.local_date = d.local_date and ws.status = 'completed') as prs,
  (select coalesce(sum(cs.duration_seconds) / 60, 0)::integer from public.cardio_sessions cs
    where cs.user_id = d.user_id and cs.local_date = d.local_date) as cardio_minutes,
  (select ds.steps from public.daily_steps ds
    where ds.user_id = d.user_id and ds.local_date = d.local_date) as steps,
  (select ds.steps >= ds.goal_steps from public.daily_steps ds
    where ds.user_id = d.user_id and ds.local_date = d.local_date) as steps_goal_met,
  (select round(avg(bw.weight_kg), 2) from public.body_weight_logs bw
    where bw.user_id = d.user_id and bw.local_date = d.local_date) as bodyweight_kg
from days d;

-- -----------------------------------------------------------------------------
-- Permisos de ejecución: solo usuarios autenticados.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant select on public.v_bodyweight_trend, public.v_weekly_muscle_volume,
                public.v_exercise_progress, public.v_activity_calendar to authenticated;
revoke all on public.v_bodyweight_trend, public.v_weekly_muscle_volume,
              public.v_exercise_progress, public.v_activity_calendar from anon;
