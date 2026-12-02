import type { StudentDTO } from "../shared/api-types.js"
import { db, must } from "./db.js"
import { HttpError, type ApiRequest } from "./http.js"

interface StudentRow {
  id: string
  full_name: string
  email: string
}

const toStudent = (row: StudentRow): StudentDTO => ({
  id: row.id,
  fullName: row.full_name,
  email: row.email,
})

/**
 * Identifica al estudiante de la petición.
 *
 * El navegador inicia sesión directamente con Supabase Auth y manda su access
 * token en `Authorization: Bearer …`. Acá el token se valida contra Supabase
 * (no se confía en nada que declare el cliente) y el estudiante es siempre el
 * dueño del token: ningún endpoint recibe un "studentId" desde afuera.
 */
export async function authenticate(req: ApiRequest): Promise<StudentDTO> {
  const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) throw new HttpError(401, "Iniciá sesión para continuar")

  const { data, error } = await db().auth.getUser(token)
  if (error || !data.user) {
    // 4xx de Supabase = token inválido o vencido; cualquier otra cosa es una caída del servicio.
    if (error?.status && error.status < 500) {
      throw new HttpError(401, "Tu sesión expiró. Iniciá sesión de nuevo.")
    }
    console.error("[auth]", error?.message)
    throw new HttpError(503, "No pudimos verificar tu sesión. Probá de nuevo en un momento.")
  }
  const user = data.user

  const existing = must(
    await db().from("students").select("id, full_name, email").eq("id", user.id).maybeSingle(),
  ) as StudentRow | null
  if (existing) return toStudent(existing)

  // El trigger on_auth_user_created normalmente ya lo creó; esto cubre usuarios anteriores a la migración.
  const email = user.email?.toLowerCase()
  if (!email) throw new HttpError(403, "Tu cuenta no tiene un correo asociado")
  const name = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : ""
  const created = must(
    await db()
      .from("students")
      .upsert({ id: user.id, full_name: name || email.split("@")[0], email }, { onConflict: "id" })
      .select("id, full_name, email")
      .single(),
  ) as StudentRow
  return toStudent(created)
}
