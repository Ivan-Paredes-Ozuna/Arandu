-- Arandú · autenticación
--
-- Cada estudiante ES un usuario de Supabase Auth: students.id = auth.users.id.
-- Al registrarse, un trigger crea su fila en public.students con el nombre
-- que viene en los metadatos del registro (raw_user_meta_data.full_name).

alter table public.students alter column id drop default;

alter table public.students
  add constraint students_id_fkey
  foreign key (id) references auth.users (id) on delete cascade;

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  insert into public.students (id, full_name, email)
  values (
    new.id,
    -- si no dio nombre, se usa la parte local del correo
    coalesce(v_name, split_part(new.email, '@', 1)),
    lower(new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Solo lo ejecuta el trigger; nadie puede invocarlo por la API.
revoke all on function public.handle_new_user() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.handle_new_user() from anon, authenticated;
  end if;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
