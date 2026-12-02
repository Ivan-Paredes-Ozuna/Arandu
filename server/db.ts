import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { HttpError } from "./http.js"

let client: SupabaseClient | undefined

/**
 * Cliente de Supabase con la service_role key. Solo se usa en el servidor:
 * la clave nunca se envía al navegador y por eso ninguna variable lleva el
 * prefijo VITE_.
 */
export function db(): SupabaseClient {
  if (client) return client
  // La URL no es secreta, así que puede reutilizar la que ya usa el navegador.
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new HttpError(
      500,
      "Falta configurar SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el servidor",
    )
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return client
}

/** Devuelve `data` o lanza un 500 genérico (el detalle queda solo en los logs). */
export function must<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) {
    console.error("[supabase]", result.error.message)
    throw new HttpError(500, "Error al acceder a la base de datos")
  }
  return result.data as T
}
