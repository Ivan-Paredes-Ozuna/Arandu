// Verifica que las migraciones + el seed se aplican desde cero y dejan los datos esperados.
// Usa PGlite (Postgres en WebAssembly): no requiere Docker ni credenciales.
//   pnpm db:verify
import { PGlite } from "@electric-sql/pglite"
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const db = new PGlite({ extensions: { pgcrypto } })

// Lo que Supabase ya trae y que las migraciones/seed usan: pgcrypto y el esquema auth.
await db.exec(`
  create schema auth;
  create schema extensions;
  create extension pgcrypto schema extensions;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud varchar, role varchar,
    email varchar unique, encrypted_password varchar, email_confirmed_at timestamptz,
    raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token varchar, recovery_token varchar, email_change_token_new varchar,
    email_change varchar, email_change_token_current varchar, phone_change varchar,
    phone_change_token varchar, reauthentication_token varchar
  );
  create table auth.identities (
    id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade,
    provider_id text not null, provider text not null, identity_data jsonb not null,
    last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
    unique (provider_id, provider)
  );
`)

// Roles que Supabase ya trae y que las migraciones usan.
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`)

const migrationsDir = path.join(root, "supabase", "migrations")
const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort()
for (const file of files) {
  await db.exec(await readFile(path.join(migrationsDir, file), "utf8"))
  console.log(`✓ migración ${file}`)
}

const seed = await readFile(path.join(root, "supabase", "seed.sql"), "utf8")
await db.exec(seed)
await db.exec(seed) // el seed debe poder re-ejecutarse sin duplicar ni fallar
console.log("✓ seed (aplicado dos veces)")

let failures = 0
async function check(name, sql, expected) {
  const { rows } = await db.query(sql)
  const actual = rows[0] && Object.values(rows[0])[0]
  const ok = String(actual) === String(expected)
  if (!ok) failures++
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : ` (esperado ${expected}, obtenido ${actual})`}`)
}

await check("3 cursos", "select count(*) from courses", 3)
await check("27 actividades", "select count(*) from activities", 27)
await check("1 estudiante (lo crea el trigger de auth)", "select count(*) from students", 1)
await check("el estudiante es Ana Pérez", "select full_name from students", "Ana Pérez")
await check(
  "la contraseña demo valida contra el hash",
  "select encrypted_password = extensions.crypt('arandu-demo-2026', encrypted_password) from auth.users",
  true,
)
await check(
  "Ana tiene 42 % en Bases de Datos",
  `select round(sum(coalesce(p.progress_percent, 0))::numeric / count(*))
   from enrollments e
   join course_units u on u.course_id = e.course_id
   join activities a on a.unit_id = u.id
   left join activity_progress p on p.enrollment_id = e.id and p.activity_id = a.id
   where e.id = md5('enrollment:ana.perez@estudiante.edu:bases-de-datos')::uuid`,
  42,
)
await check("75 min declarados esta semana", "select sum(minutes) from weekly_availability", 75)
await check(
  "RLS activo en todas las tablas",
  "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity",
  0,
)

// anon no debe poder leer nada
await db.exec("set role anon")
let anonBlocked = false
try {
  await db.query("select * from students")
} catch {
  anonBlocked = true
}
await db.exec("reset role")
console.log(`${anonBlocked ? "✓" : "✗"} el rol anon no puede leer tablas`)
if (!anonBlocked) failures++

// el trigger rechaza actividades de otro curso
let triggerBlocked = false
try {
  await db.query(`
    insert into activity_progress (enrollment_id, activity_id, progress_percent)
    values (md5('enrollment:ana.perez@estudiante.edu:bases-de-datos')::uuid,
            md5('activity:programacion-i:1:1')::uuid, 10)`)
} catch {
  triggerBlocked = true
}
console.log(`${triggerBlocked ? "✓" : "✗"} no se puede registrar avance de una actividad de otro curso`)
if (!triggerBlocked) failures++

// replace_study_plan reemplaza de forma atómica
await db.query(
  `select replace_study_plan(
     md5('enrollment:ana.perez@estudiante.edu:bases-de-datos')::uuid,
     date '2026-11-30',
     jsonb_build_array(jsonb_build_object('dayOfWeek', 3, 'activityId', md5('activity:bases-de-datos:4:1')::uuid, 'minutes', 8)))`,
)
await db.query(
  `select replace_study_plan(
     md5('enrollment:ana.perez@estudiante.edu:bases-de-datos')::uuid,
     date '2026-11-30',
     jsonb_build_array(jsonb_build_object('dayOfWeek', 4, 'activityId', md5('activity:bases-de-datos:4:2')::uuid, 'minutes', 10)))`,
)
await check("replace_study_plan deja un solo plan por semana", "select count(*) from study_plans", 1)
await check("replace_study_plan deja solo los ítems nuevos", "select count(*) from study_plan_items", 1)

// registro: el trigger crea el perfil con el nombre de los metadatos o, si falta, con el correo
await db.query(`
  insert into auth.users (id, email, raw_user_meta_data)
  values (gen_random_uuid(), 'Luis.Gomez@Estudiante.edu', '{"full_name": "  Luis Gómez "}'),
         (gen_random_uuid(), 'sin.nombre@estudiante.edu', '{}')`)
await check(
  "registro con nombre (correo en minúsculas)",
  "select full_name from students where email = 'luis.gomez@estudiante.edu'",
  "Luis Gómez",
)
await check(
  "registro sin nombre usa la parte local del correo",
  "select full_name from students where email = 'sin.nombre@estudiante.edu'",
  "sin.nombre",
)
await db.query("delete from auth.users where email = 'sin.nombre@estudiante.edu'")
await check("borrar el usuario borra su perfil", "select count(*) from students", 2)

await db.close()
if (failures > 0) {
  console.error(`\n${failures} verificación(es) fallaron`)
  process.exit(1)
}
console.log("\nBase de datos reproducible: OK")
