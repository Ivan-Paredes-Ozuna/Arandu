// Tipos y utilidades HTTP independientes de la plataforma (Vercel, Vite dev, tests).

export interface ApiRequest {
  method: string
  /** Ruta sin query string, ej. "/api/courses/bases-de-datos" */
  pathname: string
  query: URLSearchParams
  /** Cabeceras en minúsculas */
  headers: Record<string, string | undefined>
  /** Cuerpo ya parseado (JSON) o undefined */
  body: unknown
}

export interface ApiResponse {
  status: number
  body: unknown
  headers?: Record<string, string>
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export const ok = (body: unknown, status = 200): ApiResponse => ({ status, body })

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function assertUuid(value: string, name: string): string {
  if (!UUID_RE.test(value)) throw new HttpError(400, `${name} inválido`)
  return value
}
