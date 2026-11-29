-- Pruebas de integración del esquema: RLS entre usuarios, RPCs, PRs, cuotas y sync offline.
-- Cualquier fallo lanza una excepción y detiene psql (ON_ERROR_STOP).
\set ON_ERROR_STOP 1

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'ASSERT FALLÓ: %', msg; end if;
end $$;

-- Ejecuta un SQL que DEBE fallar con un mensaje que contenga p_expected.
create or replace function pg_temp.assert_fails(p_sql text, p_expected text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_expected in sqlerrm) = 0 then
      raise exception 'ASSERT FALLÓ: se esperaba "%" pero falló con "%"', p_expected, sqlerrm;
    end if;
    return;
  end;
  raise exception 'ASSERT FALLÓ: se esperaba error "%" y no falló: %', p_expected, p_sql;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');
select private.grant_plan('a@test.local', 'founder');

select pg_temp.assert((select count(*) from public.profiles) = 2, 'el alta crea perfiles');
select pg_temp.assert((select count(*) from public.exercises where source = 'seed') >= 40, 'seed de ejercicios cargado');

-- ===================== Usuario A (founder) =====================
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);

select pg_temp.assert(public.is_premium(), 'founder es premium');
select pg_temp.assert(public.has_feature('data_export'), 'founder tiene exportación');
select pg_temp.assert((select bool_and(enabled) from public.get_my_entitlements()), 'founder: todo habilitado');

update public.training_profiles set days_per_week = 2;
insert into public.user_equipment (equipment_key)
  select key from public.equipment where is_standard and category <> 'cardio';
insert into public.user_injuries (body_part, avoid_patterns) values ('hombro', '{vertical_push}');

select set_config('test.routine_id', public.save_routine(jsonb_build_object(
  'name', 'Test', 'source', 'ai', 'activate', true,
  'days', jsonb_build_array(jsonb_build_object('name', 'Push', 'exercises', jsonb_build_array(
    jsonb_build_object('exercise_id', (select id from public.exercises where slug = 'barbell-bench-press'),
                       'target_sets', 3, 'rep_min', 6, 'rep_max', 8),
    jsonb_build_object('exercise_id', (select id from public.exercises where slug = 'cable-fly'))))))
)::text, false);

select pg_temp.assert((select count(*) from public.routine_exercises) = 2, 'save_routine crea ejercicios');
select public.duplicate_routine_day((select id from public.routine_days where position = 0));
select pg_temp.assert((select count(*) from public.routine_days) = 2, 'duplicate_routine_day');
select public.reorder_routine_exercises(d.id, array(select id from public.routine_exercises where routine_day_id = d.id order by position desc))
  from public.routine_days d where d.position = 0;

select pg_temp.assert(
  (select count(*) from public.suggest_exercise_alternatives((select id from public.exercises where slug = 'barbell-bench-press'))) > 0,
  'hay alternativas para press de banca');
select pg_temp.assert(
  not exists (select 1 from public.suggest_exercise_alternatives((select id from public.exercises where slug = 'barbell-bench-press')) s
               where s.movement_pattern = 'vertical_push'),
  'las alternativas respetan las lesiones');

-- Sesión 1 (línea base)
insert into public.workout_sessions (id, name, local_date, started_at)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'S1', '2026-11-16', '2026-11-16 10:00');
insert into public.workout_exercises (id, session_id, exercise_id, position)
  values ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
          (select id from public.exercises where slug = 'barbell-bench-press'), 0);
insert into public.workout_sets (id, workout_exercise_id, set_index, set_type, weight_kg, reps, is_completed) values
  (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001', 0, 'warmup', 40, 10, true),
  (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001', 1, 'working', 80, 8, true),
  (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000001', 2, 'working', 80, 7, true);
select pg_temp.assert(
  (public.finalize_workout_session('aaaaaaaa-0000-0000-0000-000000000001', '2026-11-16 11:20') ->> 'pr_count')::int = 0,
  'la primera sesión es línea base');
select pg_temp.assert(
  (select total_volume_kg from public.workout_sessions where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 1200,
  'volumen excluye calentamiento');

-- Sesión 2 (PRs)
insert into public.workout_sessions (id, name, local_date, started_at)
  values ('aaaaaaaa-0000-0000-0000-000000000002', 'S2', '2026-11-18', '2026-11-18 10:00');
insert into public.workout_exercises (id, session_id, exercise_id, position)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002',
          (select id from public.exercises where slug = 'barbell-bench-press'), 0);
select pg_temp.assert(
  (select count(*) from public.get_last_performance(array[(select id from public.exercises where slug = 'barbell-bench-press')],
                                                    'aaaaaaaa-0000-0000-0000-000000000002')) = 3,
  'get_last_performance devuelve la sesión anterior');
insert into public.workout_sets (id, workout_exercise_id, set_index, weight_kg, reps, is_completed) values
  ('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 0, 82.5, 8, true),
  (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000002', 1, 80, 9, true);

update public.workout_sets set reps = 1, client_updated_at = now() - interval '1 day'
 where id = 'cccccccc-0000-0000-0000-000000000001';
select pg_temp.assert((select reps from public.workout_sets where id = 'cccccccc-0000-0000-0000-000000000001') = 8,
  'last-write-wins ignora escrituras atrasadas');

select pg_temp.assert(
  (public.finalize_workout_session('aaaaaaaa-0000-0000-0000-000000000002', '2026-11-18 11:25') ->> 'pr_count')::int = 4,
  'se detectan 4 PRs');
select pg_temp.assert(
  (public.finalize_workout_session('aaaaaaaa-0000-0000-0000-000000000002') ->> 'pr_count')::int = 4,
  'finalize es idempotente');

update public.workout_exercises set exercise_id = (select id from public.exercises where slug = 'machine-chest-press')
 where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.assert(
  (select bool_and(exercise_id = (select id from public.exercises where slug = 'machine-chest-press'))
     from public.workout_sets where workout_exercise_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
  'el intercambio de ejercicio reasigna las series');

insert into public.body_weight_logs (local_date, weight_kg)
  select d::date, 80 from generate_series('2026-11-01'::date, '2026-11-28', '1 day') d;
insert into public.daily_steps (local_date, steps) values ('2026-11-27', 12000), ('2026-11-28', 11000);
select pg_temp.assert((select avg_7d from public.v_bodyweight_trend order by local_date desc limit 1) = 80, 'media móvil de peso');
select pg_temp.assert((select steps_current_days from public.get_streaks('2026-11-28')) = 2, 'racha de pasos');
select pg_temp.assert((select training_current_weeks from public.get_streaks('2026-11-28')) = 1, 'racha de entreno');
select pg_temp.assert((select count(*) from public.get_weekly_summary(4, '2026-11-28')) = 4, 'resumen semanal');
select pg_temp.assert(exists (select 1 from public.v_weekly_muscle_volume where muscle_key = 'chest'), 'volumen por músculo');

-- ===================== Usuario B (free) =====================
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);

select pg_temp.assert((select count(*) from public.workout_sessions) = 0, 'B no ve sesiones de A');
select pg_temp.assert((select count(*) from public.routines) = 0, 'B no ve rutinas de A');
select pg_temp.assert((select count(*) from public.body_weight_logs) = 0, 'B no ve pesos de A');
select pg_temp.assert_fails(
  format('insert into public.routine_days (routine_id, position, name) values (%L, 9, %L)', current_setting('test.routine_id'), 'x'),
  'parent_not_found');
select pg_temp.assert_fails(
  $q$insert into public.personal_records (user_id, exercise_id, record_type, value, achieved_at)
     values (auth.uid(), (select id from public.exercises limit 1), 'max_weight', 999, now())$q$,
  'row-level security');
select pg_temp.assert_fails($q$select public.finalize_workout_session('aaaaaaaa-0000-0000-0000-000000000001')$q$, 'session_not_found');
update public.subscriptions set plan_id = 'founder';
select pg_temp.assert(not public.is_premium(), 'B no puede cambiarse de plan');
insert into public.routines (name) values ('r1'), ('r2'), ('r3');
select pg_temp.assert_fails($q$insert into public.routines (name) values ('r4')$q$, 'feature_limit_reached:saved_routines');

-- ===================== anon =====================
reset role;
set role anon;
select pg_temp.assert_fails('select count(*) from public.exercises', 'permission denied');
reset role;

\echo 'OK: todas las pruebas de base de datos pasaron'
