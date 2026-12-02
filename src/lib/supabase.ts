import { createClient } from "@supabase/supabase-js"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** false si faltan las variables públicas de Supabase (ver .env.example). */
export const authConfigured = Boolean(url && anonKey)

/**
 * Cliente de Supabase del navegador: se usa SOLO para autenticación (registro,
 * inicio y cierre de sesión). Los datos de la app pasan siempre por /api, que
 * valida el token. La anon key es pública por diseño; no da acceso a las tablas
 * (todas tienen RLS sin políticas).
 */
export const supabase = createClient(
  url ?? "http://localhost:54321",
  anonKey ?? "missing-anon-key",
  { auth: { persistSession: true, autoRefreshToken: true } },
)
