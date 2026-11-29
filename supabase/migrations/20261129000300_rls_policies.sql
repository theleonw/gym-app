-- =============================================================================
-- 20261129000300_rls_policies.sql
-- Row Level Security en TODAS las tablas de public + bucket de fotos.
-- Regla general: cada usuario solo ve y modifica sus propias filas.
-- Se usa (select auth.uid()) para que Postgres lo evalúe una vez por consulta.
-- =============================================================================

-- Permisos base explícitos (no depender de los defaults del proyecto).
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

-- Activar RLS en todas las tablas de public.
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1) Tablas propias con CRUD completo del dueño (columna user_id)
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'training_profiles', 'user_equipment', 'user_injuries', 'user_settings',
    'user_favorite_exercises', 'user_exercise_notes', 'mesocycles', 'routines',
    'routine_days', 'routine_exercises', 'workout_sessions', 'workout_exercises',
    'workout_sets', 'workout_drafts', 'body_weight_logs', 'body_measurements',
    'progress_photos', 'daily_steps', 'cardio_sessions'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete_own', t);
  end loop;
end;
$$;

-- user_settings y training_profiles se crean en el alta; no se permite borrarlas.
drop policy user_settings_delete_own on public.user_settings;
drop policy training_profiles_delete_own on public.training_profiles;

-- -----------------------------------------------------------------------------
-- 2) Perfil (la PK es id = auth.users.id). Se crea en el alta, no se borra desde el cliente.
-- -----------------------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 3) Solo lectura para el dueño (escriben Edge Functions / RPC con privilegios)
--    Así el cliente no puede falsificar su plan, sus cuotas de IA ni sus PRs.
-- -----------------------------------------------------------------------------
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy user_feature_overrides_select_own on public.user_feature_overrides
  for select to authenticated using (user_id = (select auth.uid()));
create policy ai_generations_select_own on public.ai_generations
  for select to authenticated using (user_id = (select auth.uid()));
create policy personal_records_select_own on public.personal_records
  for select to authenticated using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 4) Catálogos globales: lectura para usuarios autenticados, escritura solo service_role
-- -----------------------------------------------------------------------------
create policy plans_select_all on public.plans
  for select to authenticated using (true);
create policy features_select_all on public.features
  for select to authenticated using (true);
create policy plan_features_select_all on public.plan_features
  for select to authenticated using (true);
create policy muscle_groups_select_all on public.muscle_groups
  for select to authenticated using (true);
create policy equipment_select_all on public.equipment
  for select to authenticated using (true);

-- -----------------------------------------------------------------------------
-- 5) Ejercicios: globales (owner_id null) visibles para todos; propios solo para su dueño
-- -----------------------------------------------------------------------------
create policy exercises_select_visible on public.exercises
  for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy exercises_insert_custom on public.exercises
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and source = 'custom');
create policy exercises_update_custom on public.exercises
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and source = 'custom');
create policy exercises_delete_custom on public.exercises
  for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy exercise_muscles_select_visible on public.exercise_muscles
  for select to authenticated
  using (exists (select 1 from public.exercises e
                  where e.id = exercise_id
                    and (e.owner_id is null or e.owner_id = (select auth.uid()))));
create policy exercise_muscles_write_custom on public.exercise_muscles
  for all to authenticated
  using (exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = (select auth.uid())));

create policy exercise_equipment_select_visible on public.exercise_equipment
  for select to authenticated
  using (exists (select 1 from public.exercises e
                  where e.id = exercise_id
                    and (e.owner_id is null or e.owner_id = (select auth.uid()))));
create policy exercise_equipment_write_custom on public.exercise_equipment
  for all to authenticated
  using (exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = (select auth.uid())));

-- -----------------------------------------------------------------------------
-- 6) Integridad extra: no referenciar ejercicios ajenos en rutinas/entrenos
-- -----------------------------------------------------------------------------
create or replace function private.assert_exercise_visible()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.exercises e where e.id = new.exercise_id) then
    raise exception 'exercise_not_visible:%', new.exercise_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger routine_exercises_assert_exercise
  before insert or update of exercise_id on public.routine_exercises
  for each row execute function private.assert_exercise_visible();
create trigger workout_exercises_assert_exercise
  before insert or update of exercise_id on public.workout_exercises
  for each row execute function private.assert_exercise_visible();

-- -----------------------------------------------------------------------------
-- 7) Storage: bucket privado para fotos de progreso. Ruta: '<user_id>/<archivo>'
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy progress_photos_storage_select on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy progress_photos_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy progress_photos_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy progress_photos_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Las tablas que se creen en el futuro también nacen sin acceso para anon.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
