-- Arandú · datos de demostración
--
-- Reproducible: los IDs se derivan con md5() de claves legibles, así que
-- `supabase db reset` deja siempre exactamente el mismo estado. Las fechas son
-- relativas al momento de ejecutar el seed (ej. "hace 6 días").
-- Se puede volver a ejecutar sin duplicar filas (on conflict do nothing).

-- ---------------------------------------------------------------------------
-- Usuario de la demo (Supabase Auth)
--   correo:     ana.perez@estudiante.edu
--   contraseña: arandu-demo-2026
-- El trigger on_auth_user_created crea su fila en public.students.
-- ⚠ Cuenta de demostración con contraseña pública: eliminala (o cambiale la
--   contraseña) antes de usar la base con datos reales.
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
values (
  '00000000-0000-0000-0000-000000000000',
  md5('student:ana.perez@estudiante.edu')::uuid,
  'authenticated', 'authenticated',
  'ana.perez@estudiante.edu',
  extensions.crypt('arandu-demo-2026', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}',
  '{"full_name": "Ana Pérez"}',
  now(), now(),
  '', '', '', '', '', '', '', ''
)
on conflict (id) do nothing;

insert into auth.identities
  (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values (
  md5('identity:ana.perez@estudiante.edu')::uuid,
  md5('student:ana.perez@estudiante.edu')::uuid,
  md5('student:ana.perez@estudiante.edu')::uuid::text,
  'email',
  jsonb_build_object(
    'sub', md5('student:ana.perez@estudiante.edu')::uuid::text,
    'email', 'ana.perez@estudiante.edu',
    'email_verified', true
  ),
  now(), now(), now()
)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Cursos
-- ---------------------------------------------------------------------------
insert into public.courses
  (id, slug, subject, title, level, duration_weeks, summary, description, modality,
   rating, students_count, topics, is_featured, sort_order)
values
  (md5('course:bases-de-datos')::uuid, 'bases-de-datos', 'Bases de Datos', 'Bases de Datos',
   'Intermedio', 8, 'Intermedio · 8 semanas · bloques 10–30 min',
   'Modelo relacional, consultas SQL y JOINs en actividades cortas. Ideal si tu tiempo está fragmentado.',
   'asincrónica · ayuda dentro de la plataforma',
   4.8, 312, array['SQL', 'JOIN', 'Práctica'], true, 1),
  (md5('course:programacion-i')::uuid, 'programacion-i', 'Programación I', 'Programación I',
   'Inicial', 10, 'Inicial · 10 semanas · 4 h/semana',
   'Primeros pasos en programación: lógica, variables, control de flujo y funciones, con práctica guiada.',
   'asincrónica · ayuda dentro de la plataforma',
   4.6, 540, array['Lógica', 'Funciones', 'Práctica'], false, 2),
  (md5('course:estadistica-aplicada')::uuid, 'estadistica-aplicada', 'Estadística', 'Estadística aplicada',
   'Intermedio', 6, 'Intermedio · 6 semanas',
   'Estadística descriptiva, probabilidad e inferencia aplicadas a datos reales.',
   'asincrónica · ayuda dentro de la plataforma',
   4.4, 198, array['Datos', 'Probabilidad', 'Inferencia'], false, 3)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Unidades
-- ---------------------------------------------------------------------------
insert into public.course_units (id, course_id, position, title, short_title)
select md5('unit:' || v.course_slug || ':' || v.position)::uuid, c.id, v.position, v.title, v.short_title
from (values
  ('bases-de-datos',       1, 'Modelo relacional', 'Modelo'),
  ('bases-de-datos',       2, 'Consultas SQL',     'Consultas'),
  ('bases-de-datos',       3, 'Agregaciones',      'Agregaciones'),
  ('bases-de-datos',       4, 'JOINs',             'JOINs'),
  ('programacion-i',       1, 'Fundamentos',       'Fundamentos'),
  ('programacion-i',       2, 'Control de flujo',  'Control de flujo'),
  ('estadistica-aplicada', 1, 'Estadística descriptiva', 'Descriptiva'),
  ('estadistica-aplicada', 2, 'Probabilidad',      'Probabilidad')
) as v(course_slug, position, title, short_title)
join public.courses c on c.slug = v.course_slug
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Actividades
-- ---------------------------------------------------------------------------
insert into public.activities (id, unit_id, position, title, kind, duration_min)
select md5('activity:' || v.course_slug || ':' || v.unit_position || ':' || v.position)::uuid,
       u.id, v.position, v.title, v.kind, v.duration_min
from (values
  ('bases-de-datos', 1, 1, 'Introducción al modelo relacional', 'video',     12),
  ('bases-de-datos', 1, 2, 'Tablas, claves y relaciones',       'video',     10),
  ('bases-de-datos', 1, 3, 'Diseñar un esquema',                'exercise',  15),
  ('bases-de-datos', 2, 1, 'SELECT y filtros',                  'video',     12),
  ('bases-de-datos', 2, 2, 'Ordenar y limitar resultados',      'video',      8),
  ('bases-de-datos', 2, 3, 'Consultas básicas',                 'practice',  20),
  ('bases-de-datos', 3, 1, 'GROUP BY y funciones de agregación','video',     12),
  ('bases-de-datos', 3, 2, 'HAVING y subconsultas simples',     'video',     10),
  ('bases-de-datos', 3, 3, 'Reportes con agregaciones',         'practice',  20),
  ('bases-de-datos', 4, 1, 'JOIN en SQL',                       'video',     12),
  ('bases-de-datos', 4, 2, 'INNER JOIN vs LEFT JOIN',           'video',     10),
  ('bases-de-datos', 4, 3, 'Ejercicio guiado',                  'exercise',  15),
  ('bases-de-datos', 4, 4, 'Práctica SQL',                      'practice',  30),
  ('bases-de-datos', 4, 5, 'Subconsultas con JOIN',             'video',     12),
  ('bases-de-datos', 4, 6, 'Cuestionario de JOINs',             'exercise',   8),
  ('programacion-i', 1, 1, 'Qué es un programa',                'video',     10),
  ('programacion-i', 1, 2, 'Variables y tipos de datos',        'video',     12),
  ('programacion-i', 1, 3, 'Primeros ejercicios',               'practice',  20),
  ('programacion-i', 2, 1, 'Condicionales',                     'video',     12),
  ('programacion-i', 2, 2, 'Bucles',                            'video',     12),
  ('programacion-i', 2, 3, 'Práctica de control de flujo',      'practice',  25),
  ('estadistica-aplicada', 1, 1, 'Medidas de tendencia central','video',     10),
  ('estadistica-aplicada', 1, 2, 'Dispersión y gráficos',       'video',     12),
  ('estadistica-aplicada', 1, 3, 'Analizar un conjunto de datos','practice', 20),
  ('estadistica-aplicada', 2, 1, 'Probabilidad básica',         'video',     12),
  ('estadistica-aplicada', 2, 2, 'Distribuciones comunes',      'video',     12),
  ('estadistica-aplicada', 2, 3, 'Ejercicios de probabilidad',  'exercise',  15)
) as v(course_slug, unit_position, position, title, kind, duration_min)
join public.course_units u
  on u.id = md5('unit:' || v.course_slug || ':' || v.unit_position)::uuid
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Ana ya está inscripta en Bases de Datos con 42 % de avance:
-- 6 actividades completas (unidades 1 y 2) + "JOIN en SQL" al 35 %  →  (600 + 35) / 15 actividades ≈ 42 %.
-- Su última actividad fue hace 6 días y quedó incompleta.
-- ---------------------------------------------------------------------------
insert into public.enrollments
  (id, student_id, course_id, accepted_terms, enrolled_at, last_accessed_at)
values (
  md5('enrollment:ana.perez@estudiante.edu:bases-de-datos')::uuid,
  md5('student:ana.perez@estudiante.edu')::uuid,
  md5('course:bases-de-datos')::uuid,
  true,
  now() - interval '20 days',
  now() - interval '6 days'
)
on conflict do nothing;

insert into public.activity_progress
  (enrollment_id, activity_id, progress_percent, completed_at, last_activity_at)
select
  md5('enrollment:ana.perez@estudiante.edu:bases-de-datos')::uuid,
  md5('activity:bases-de-datos:' || v.unit_position || ':' || v.position)::uuid,
  v.progress_percent,
  case when v.progress_percent = 100 then now() - v.ago else null end,
  now() - v.ago
from (values
  (1, 1, 100, interval '18 days'),
  (1, 2, 100, interval '17 days'),
  (1, 3, 100, interval '16 days'),
  (2, 1, 100, interval '14 days'),
  (2, 2, 100, interval '13 days'),
  (2, 3, 100, interval '12 days'),
  (4, 1,  35, interval '6 days')
) as v(unit_position, position, progress_percent, ago)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Tiempo disponible de la semana actual (75 min fragmentados)
-- ---------------------------------------------------------------------------
insert into public.weekly_availability (student_id, week_start, day_of_week, minutes, note)
select
  md5('student:ana.perez@estudiante.edu')::uuid,
  date_trunc('week', (now() at time zone 'America/Asuncion')::date)::date,
  v.day_of_week, v.minutes, v.note
from (values
  (1, 20, 'ej. entre clases'),
  (2,  0, 'sin bloque'),
  (3, 10, 'bloque corto'),
  (4, 15, 'después del trabajo'),
  (5,  0, 'sin bloque'),
  (6, 30, 'mañana'),
  (7,  0, 'sin bloque')
) as v(day_of_week, minutes, note)
on conflict do nothing;
