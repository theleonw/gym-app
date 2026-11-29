-- =============================================================================
-- 20261129000600_owner_founder.sql
-- El PRIMER usuario que se registra en el proyecto recibe el plan 'founder'
-- (todo habilitado, sin límites). Es la cuenta propietaria de esta instalación.
-- Los siguientes usuarios entran en 'free'. Se puede cambiar con private.grant_plan().
-- =============================================================================
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text := 'free';
begin
  -- Bloqueo para que dos registros simultáneos no sean ambos "el primero".
  perform pg_advisory_xact_lock(hashtext('gymrecomp_first_user'));
  if not exists (select 1 from public.subscriptions) then
    v_plan := 'founder';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;

  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.training_profiles (user_id) values (new.id) on conflict do nothing;
  insert into public.subscriptions (user_id, plan_id, status, provider)
  values (new.id, v_plan, 'active', 'manual') on conflict do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;
