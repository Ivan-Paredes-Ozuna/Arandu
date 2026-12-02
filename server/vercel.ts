// Adaptador de Vercel: convierte la petición HTTP de Vercel en ApiRequest y
// vuelve a escribir la respuesta. La lógica vive en server/router.ts (la misma
// que usa el servidor de desarrollo de Vite).
//
// Cada archivo de api/ exporta esta función. Las rutas anidadas tienen su propio
// archivo (api/courses/[slug].ts, etc.) porque el catch-all api/[...path].ts no
// resolvía rutas con más de un segmento en el despliegue.
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { handleApiRequest } from "./router.js"

export async function vercelHandler(req: VercelRequest, res: VercelResponse) {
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
