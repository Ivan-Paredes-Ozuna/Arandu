-- Arandú · esquema inicial
--
-- Todas las tablas tienen RLS activado y NINGUNA política: el navegador nunca
-- habla con la base de datos. Solo la API (funciones de Vercel) accede, con la
-- service_role key, que ignora RLS. Así la clave nunca llega al cliente.

-- ---------------------------------------------------------------------------
-- Estudiantes
-- ---------------------------------------------------------------------------
create table public.students (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null check (char_length(btrim(full_name)) > 0),
  email      text not null unique check (email = lower(email)),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catálogo: cursos, unidades y actividades
-- ---------------------------------------------------------------------------
create table public.courses (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  subject        text not null,                 -- etiqueta de la portada
  title          text not null,
  level          text not null check (level in ('Inicial', 'Intermedio', 'Avanzado')),
  duration_weeks smallint not null check (duration_weeks > 0),
  summary        text not null,                 -- línea de la tarjeta del catálogo
  description    text not null,
  modality       text not null,
  rating         numeric(2, 1) not null check (rating between 0 and 5),
  students_count integer not null default 0 check (students_count >= 0),
  topics         text[] not null default '{}',
  is_featured    boolean not null default false,
  sort_order     smallint not null default 0,
  created_at     timestamptz not null default now()
);

create table public.course_units (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  position    smallint not null check (position > 0),
  title       text not null,
  short_title text not null,
  unique (course_id, position)
);

create table public.activities (
  id           uuid primary key default gen_random_uuid(),
  unit_id      uuid not null references public.course_units (id) on delete cascade,
  position     smallint not null check (position > 0),
  title        text not null,
  kind         text not null check (kind in ('video', 'exercise', 'practice')),
  duration_min smallint not null check (duration_min between 1 and 240),
  unique (unit_id, position)
);

-- ---------------------------------------------------------------------------
-- Inscripciones y avance
-- ---------------------------------------------------------------------------
create table public.enrollments (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students (id) on delete cascade,
  course_id      uuid not null references public.courses (id) on delete cascade,
  accepted_terms boolean not null check (accepted_terms),
  status         text not null default 'active' check (status in ('active', 'completed', 'dropped')),
  enrolled_at    timestamptz not null default now(),
  -- último curso con el que interactuó el estudiante: define el "curso actual"
  last_accessed_at timestamptz not null default now(),
  unique (student_id, course_id)
);
create index enrollments_course_id_idx on public.enrollments (course_id);
create index enrollments_student_recent_idx on public.enrollments (student_id, last_accessed_at desc);

-- ¿Pertenece la actividad al curso de la inscripción?
create function public.activity_belongs_to_enrollment(p_enrollment_id uuid, p_activity_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.course_units u on u.course_id = e.course_id
    join public.activities a on a.unit_id = u.id
    where e.id = p_enrollment_id and a.id = p_activity_id
  );
$$;

create table public.activity_progress (
  enrollment_id    uuid not null references public.enrollments (id) on delete cascade,
  activity_id      uuid not null references public.activities (id) on delete cascade,
  progress_percent smallint not null default 0 check (progress_percent between 0 and 100),
  completed_at     timestamptz,
  last_activity_at timestamptz not null default now(),
  primary key (enrollment_id, activity_id),
  check ((progress_percent = 100) = (completed_at is not null))
);
create index activity_progress_activity_id_idx on public.activity_progress (activity_id);

-- ---------------------------------------------------------------------------
-- Tiempo disponible por semana y plan adaptado
-- ---------------------------------------------------------------------------
create table public.weekly_availability (
  student_id  uuid not null references public.students (id) on delete cascade,
  week_start  date not null check (extract(isodow from week_start) = 1), -- siempre lunes
  day_of_week smallint not null check (day_of_week between 1 and 7),     -- 1 = lunes
  minutes     smallint not null default 0 check (minutes between 0 and 480),
  note        text not null default '' check (char_length(note) <= 80),
  primary key (student_id, week_start, day_of_week)
);

create table public.study_plans (
  id            uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  week_start    date not null check (extract(isodow from week_start) = 1),
  created_at    timestamptz not null default now(),
  unique (enrollment_id, week_start)
);

create table public.study_plan_items (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.study_plans (id) on delete cascade,
  position    smallint not null check (position >= 0),
  day_of_week smallint not null check (day_of_week between 1 and 7),
  activity_id uuid not null references public.activities (id) on delete cascade,
  minutes     smallint not null check (minutes > 0),
  unique (plan_id, position)
);
create index study_plan_items_activity_id_idx on public.study_plan_items (activity_id);

-- ---------------------------------------------------------------------------
-- Pedidos de ayuda
-- ---------------------------------------------------------------------------
create table public.help_requests (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  course_id   uuid references public.courses (id) on delete set null,
  activity_id uuid references public.activities (id) on delete set null,
  question    text not null check (char_length(btrim(question)) between 5 and 2000),
  is_private  boolean not null default false,
  status      text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at  timestamptz not null default now()
);
create index help_requests_student_idx on public.help_requests (student_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Integridad: la actividad debe pertenecer al curso de la inscripción
-- ---------------------------------------------------------------------------
create function public.check_progress_activity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not public.activity_belongs_to_enrollment(new.enrollment_id, new.activity_id) then
    raise exception 'La actividad % no pertenece al curso de la inscripción %', new.activity_id, new.enrollment_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger activity_progress_check_activity
  before insert or update of enrollment_id, activity_id on public.activity_progress
  for each row execute function public.check_progress_activity();

create function public.check_plan_item_activity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_enrollment_id uuid;
begin
  select enrollment_id into v_enrollment_id from public.study_plans where id = new.plan_id;
  if not public.activity_belongs_to_enrollment(v_enrollment_id, new.activity_id) then
    raise exception 'La actividad % no pertenece al curso del plan %', new.activity_id, new.plan_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger study_plan_items_check_activity
  before insert or update of plan_id, activity_id on public.study_plan_items
  for each row execute function public.check_plan_item_activity();

-- ---------------------------------------------------------------------------
-- Reemplazo atómico del plan de una semana (supabase-js no tiene transacciones)
-- p_items: [{ "dayOfWeek": 3, "activityId": "<uuid>", "minutes": 10 }, ...]
-- ---------------------------------------------------------------------------
create function public.replace_study_plan(p_enrollment_id uuid, p_week_start date, p_items jsonb)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_plan_id uuid;
begin
  delete from public.study_plans
  where enrollment_id = p_enrollment_id and week_start = p_week_start;

  insert into public.study_plans (enrollment_id, week_start)
  values (p_enrollment_id, p_week_start)
  returning id into v_plan_id;

  insert into public.study_plan_items (plan_id, position, day_of_week, activity_id, minutes)
  select
    v_plan_id,
    (item.ord - 1)::smallint,
    (item.value ->> 'dayOfWeek')::smallint,
    (item.value ->> 'activityId')::uuid,
    (item.value ->> 'minutes')::smallint
  from jsonb_array_elements(p_items) with ordinality as item(value, ord);

  return v_plan_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seguridad: RLS sin políticas + sin privilegios para los roles públicos.
-- (Los roles anon/authenticated/service_role existen en Supabase; el bloque
-- condicional permite correr la misma migración en un Postgres común.)
-- ---------------------------------------------------------------------------
alter table public.students            enable row level security;
alter table public.courses             enable row level security;
alter table public.course_units        enable row level security;
alter table public.activities          enable row level security;
alter table public.enrollments         enable row level security;
alter table public.activity_progress   enable row level security;
alter table public.weekly_availability enable row level security;
alter table public.study_plans         enable row level security;
alter table public.study_plan_items    enable row level security;
alter table public.help_requests       enable row level security;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      -- que las tablas y funciones futuras tampoco queden abiertas por defecto
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end if;
  end loop;

  revoke all on function public.replace_study_plan(uuid, date, jsonb) from public;
  revoke all on function public.activity_belongs_to_enrollment(uuid, uuid) from public;

  -- los triggers corren con los privilegios de quien escribe (service_role)
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.replace_study_plan(uuid, date, jsonb) to service_role;
    grant execute on function public.activity_belongs_to_enrollment(uuid, uuid) to service_role;
  end if;
end
$$;
