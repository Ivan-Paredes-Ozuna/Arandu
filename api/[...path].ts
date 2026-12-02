// Función serverless de Vercel: atiende todo lo que cuelga de /api/*.
// Es un adaptador fino; la lógica vive en server/router.ts (la misma que usa
// el servidor de desarrollo de Vite). Se agrupa todo en UNA función para no
// acercarse al límite de funciones por despliegue del plan gratuito.
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { handleApiRequest } from "../server/router.js"

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("X-Content-Type-Options", "nosniff")

  let body: unknown
  try {
    body = req.body // Vercel parsea el JSON; si es inválido lanza al leerlo
  } catch {
    res.status(400).json({ error: "El cuerpo no es un JSON válido" })
    return
  }

  const url = new URL(req.url ?? "/", "http://localhost")
  const headers: Record<string, string | undefined> = {}
  for (const [name, value] of Object.entries(req.headers)) {
    headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value
  }

  const result = await handleApiRequest({
    method: (req.method ?? "GET").toUpperCase(),
    pathname: url.pathname,
    query: url.searchParams,
    headers,
    body,
  })

  for (const [name, value] of Object.entries(result.headers ?? {})) res.setHeader(name, value)
  res.status(result.status).json(result.body)
}
