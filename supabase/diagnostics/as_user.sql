-- Diagnóstico: ejecuta lo que hace la app como el primer usuario (rol authenticated) y deshace todo.
\set ON_ERROR_STOP off
\pset pager off
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id::text from auth.users order by created_at limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
select 'uid' as k, auth.uid()::text as v;
select 'exercises' k, count(*)::text v from public.exercises
union all select 'exercise_muscles', count(*)::text from public.exercise_muscles
union all select 'exercise_equipment', count(*)::text from public.exercise_equipment
union all select 'muscle_groups', count(*)::text from public.muscle_groups
union all select 'equipment', count(*)::text from public.equipment
union all select 'profiles', count(*)::text from public.profiles
union all select 'training_profiles', count(*)::text from public.training_profiles
union all select 'user_settings', count(*)::text from public.user_settings
union all select 'subscriptions', count(*)::text from public.subscriptions;
select feature_key, enabled, quota_limit, used, plan_id from public.get_my_entitlements();
savepoint a;
insert into public.routines (user_id, name, source) values (auth.uid(), 'diag', 'manual') returning id as routine_id \gset
insert into public.routine_days (routine_id, user_id, name, position) values (:'routine_id', auth.uid(), 'Día 1', 0) returning id as day_id \gset
insert into public.routine_exercises (routine_day_id, user_id, exercise_id, position, target_sets, rep_min, rep_max, target_rir, rest_seconds, warmup_sets)
  values (:'day_id', auth.uid(), (select id from public.exercises limit 1), 0, 3, 8, 12, 2, 120, 0);
select 'routine insert OK' as result;
rollback to savepoint a;
savepoint b;
insert into public.workout_sessions (id, user_id, name, local_date, started_at, status, client_updated_at)
  values ('00000000-0000-4000-8000-000000000001', auth.uid(), 'diag', current_date, now(), 'in_progress', now());
insert into public.workout_exercises (id, session_id, exercise_id, position, client_updated_at)
  values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', (select id from public.exercises limit 1), 0, now());
insert into public.workout_sets (id, workout_exercise_id, set_index, set_type, weight_kg, reps, is_completed, client_updated_at)
  values ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 0, 'working', 50, 10, true, now());
select * from public.get_last_performance(array[(select id from public.exercises limit 1)], null) limit 1;
select * from public.get_exercise_bests(array[(select id from public.exercises limit 1)]) limit 1;
select 'workout insert OK' as result;
rollback to savepoint b;
insert into public.workout_drafts (user_id, session_id, payload, schema_version, client_updated_at) values (auth.uid(), '00000000-0000-4000-8000-000000000001', '{}', 1, now());
rollback;
