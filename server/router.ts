import { z } from "zod"
import type { StudentDTO } from "../shared/api-types.js"
import { authenticate } from "./auth.js"
import { getCourse, listCourses } from "./courses.js"
import { enroll, getCurrentEnrollment, setActivityProgress } from "./enrollments.js"
import { createHelpRequest, helpRequestSchema } from "./help.js"
import { HttpError, assertUuid, ok, type ApiRequest, type ApiResponse } from "./http.js"
import {
  availabilitySchema,
  generatePlan,
  getAvailability,
  getPlan,
  saveAvailability,
} from "./planning.js"

type Params = Record<string, string>
/** `student` es el dueño del token: siempre viene de `authenticate`, nunca del cliente. */
type Handler = (req: ApiRequest, params: Params, student: StudentDTO) => Promise<ApiResponse>

interface Route {
  method: string
  pattern: string
  handler: Handler
  /** Sin sesión. Solo para el chequeo de salud. */
  public?: boolean
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

z.config(z.locales.es()) // mensajes de validación en español

/** Valida el cuerpo JSON con zod y traduce el error a un 400 legible. */
function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body ?? {})
  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue?.path.join(".")
    throw new HttpError(400, issue ? (field ? `${field}: ${issue.message}` : issue.message) : "Datos inválidos")
  }
  return result.data
}

const enrollmentSchema = z.object({
  courseSlug: z.string().regex(SLUG_RE).max(80),
  acceptedTerms: z.boolean(),
})
const progressSchema = z.object({ progressPercent: z.number().int().min(0).max(100) })
const planSchema = z.object({ weekStart: z.string().optional() })

const routes: Route[] = [
  { method: "GET", pattern: "/api/health", public: true, handler: async () => ok({ ok: true }) },
  { method: "GET", pattern: "/api/me", handler: async (_req, _params, student) => ok(student) },

  {
    method: "GET",
    pattern: "/api/courses",
    handler: async (_req, _params, student) => ok({ courses: await listCourses(student) }),
  },
  {
    method: "GET",
    pattern: "/api/courses/:slug",
    handler: async (_req, { slug }, student) => {
      if (!SLUG_RE.test(slug)) throw new HttpError(404, "Curso no encontrado")
      return ok(await getCourse(student, slug))
    },
  },

  {
    method: "POST",
    pattern: "/api/enrollments",
    handler: async (req, _params, student) => {
      const { courseSlug, acceptedTerms } = parseBody(enrollmentSchema, req.body)
      const { enrollment, created } = await enroll(student, courseSlug, acceptedTerms)
      return ok(enrollment, created ? 201 : 200)
    },
  },
  {
    method: "GET",
    pattern: "/api/enrollments/current",
    handler: async (_req, _params, student) => ok(await getCurrentEnrollment(student)),
  },
  {
    method: "PUT",
    pattern: "/api/activities/:id/progress",
    handler: async (req, { id }, student) => {
      const { progressPercent } = parseBody(progressSchema, req.body)
      return ok(await setActivityProgress(student, assertUuid(id, "id de actividad"), progressPercent))
    },
  },

  {
    method: "GET",
    pattern: "/api/availability",
    handler: async (req, _params, student) =>
      ok(await getAvailability(student, req.query.get("week"))),
  },
  {
    method: "PUT",
    pattern: "/api/availability",
    handler: async (req, _params, student) =>
      ok(await saveAvailability(student, parseBody(availabilitySchema, req.body))),
  },

  {
    method: "GET",
    pattern: "/api/plan",
    handler: async (req, _params, student) => ok(await getPlan(student, req.query.get("week"))),
  },
  {
    method: "POST",
    pattern: "/api/plan",
    handler: async (req, _params, student) => {
      const { weekStart } = parseBody(planSchema, req.body)
      return ok(await generatePlan(student, weekStart ?? null), 201)
    },
  },

  {
    method: "POST",
    pattern: "/api/help-requests",
    handler: async (req, _params, student) =>
      ok(await createHelpRequest(student, parseBody(helpRequestSchema, req.body)), 201),
  },
]

function match(pattern: string, pathname: string): Params | null {
  const want = pattern.split("/")
  const have = pathname.split("/")
  if (want.length !== have.length) return null
  const params: Params = {}
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(":")) {
      let value: string
      try {
        value = decodeURIComponent(have[i])
      } catch {
        return null
      }
      if (!value) return null
      params[want[i].slice(1)] = value
    } else if (want[i] !== have[i]) {
      return null
    }
  }
  return params
}

const BODY_METHODS = new Set(["POST", "PUT", "PATCH"])

async function dispatch(req: ApiRequest): Promise<ApiResponse> {
  const pathname = req.pathname.length > 1 ? req.pathname.replace(/\/+$/, "") : req.pathname
  const candidates = routes
    .map((route) => ({ route, params: match(route.pattern, pathname) }))
    .filter((c): c is { route: Route; params: Params } => c.params !== null)

  if (candidates.length === 0) throw new HttpError(404, "Ruta no encontrada")
  const hit = candidates.find((c) => c.route.method === req.method)
  if (!hit) {
    return {
      status: 405,
      body: { error: "Método no permitido" },
      headers: { Allow: candidates.map((c) => c.route.method).join(", ") },
    }
  }

  // Primero la identidad: una petición sin sesión no obtiene ninguna otra respuesta.
  const student = hit.route.public ? null : await authenticate(req)

  // Exigir JSON evita que un formulario de otro sitio dispare escrituras (CSRF).
  if (BODY_METHODS.has(req.method) && !req.headers["content-type"]?.includes("application/json")) {
    throw new HttpError(415, "El cuerpo debe enviarse como application/json")
  }
  return hit.route.handler(req, hit.params, student as StudentDTO)
}

/** Punto de entrada común: Vercel y el servidor de desarrollo llaman a esta función. */
export async function handleApiRequest(req: ApiRequest): Promise<ApiResponse> {
  try {
    const res = await dispatch(req)
    return { ...res, headers: { "Cache-Control": "no-store", ...res.headers } }
  } catch (error) {
    const headers = { "Cache-Control": "no-store" }
    if (error instanceof HttpError) {
      return { status: error.status, body: { error: error.message }, headers }
    }
    console.error("[api] error no controlado", error)
    return { status: 500, body: { error: "Error interno del servidor" }, headers }
  }
}
