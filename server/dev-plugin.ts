// Plugin de Vite: sirve /api/* en `pnpm dev` con el mismo router que Vercel,
// sin necesitar la CLI de Vercel. Solo se activa en desarrollo (apply: "serve").
// Importa únicamente tipos: el router se carga con ssrLoadModule para que Vite
// resuelva los imports ".js" → ".ts" y recargue al editar el código del servidor.
import type { IncomingMessage } from "node:http"
import { loadEnv, type Plugin } from "vite"

const ENV_KEYS = ["SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "APP_TIMEZONE"]
const MAX_BODY_BYTES = 1_000_000

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new Error("body too large")
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString("utf8")
}

export function apiDevServer(): Plugin {
  return {
    name: "arandu-api-dev",
    apply: "serve",
    configureServer(server) {
      // Las variables sin prefijo VITE_ no llegan al navegador; las leemos de .env.local para el servidor.
      const env = loadEnv(server.config.mode, server.config.root, "")
      for (const key of ENV_KEYS) {
        if (env[key] && !process.env[key]) process.env[key] = env[key]
      }

      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !/^\/api(\/|\?|$)/.test(req.url)) return next()

        const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
          res.statusCode = status
          res.setHeader("Content-Type", "application/json; charset=utf-8")
          res.setHeader("X-Content-Type-Options", "nosniff")
          for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
          res.end(JSON.stringify(body))
        }

        let body: unknown
        try {
          const raw = await readBody(req)
          // Igual que Vercel: solo se parsea si el cliente declara JSON; si no, el router responde 415.
          if (raw) body = req.headers["content-type"]?.includes("application/json") ? JSON.parse(raw) : raw
        } catch {
          return send(400, { error: "El cuerpo no es un JSON válido" })
        }

        try {
          const { handleApiRequest } = (await server.ssrLoadModule("/server/router.ts")) as {
            handleApiRequest: typeof import("./router.js").handleApiRequest
          }
          const url = new URL(req.url, "http://localhost")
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
          send(result.status, result.body, result.headers)
        } catch (error) {
          server.config.logger.error(`[api] ${error instanceof Error ? error.stack : String(error)}`)
          send(500, { error: "Error interno del servidor" })
        }
      })
    },
  }
}
