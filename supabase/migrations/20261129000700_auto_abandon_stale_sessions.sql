-- Un solo entreno "en curso" por usuario. Si llega uno nuevo (p.ej. el anterior quedó colgado en otro
-- dispositivo o se reinstaló la app), el anterior se marca como abandonado en vez de rechazar el nuevo.
create or replace function private.abandon_other_in_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'in_progress' then
    update public.workout_sessions s
       set status = 'abandoned',
           ended_at = coalesce(s.ended_at, greatest(s.started_at, now())),
           client_updated_at = now()
     where s.user_id = new.user_id
       and s.status = 'in_progress'
       and s.id <> new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists workout_sessions_abandon_others on public.workout_sessions;
create trigger workout_sessions_abandon_others
  before insert or update of status on public.workout_sessions
  for each row execute function private.abandon_other_in_progress();
