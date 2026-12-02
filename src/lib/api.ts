import type {
  ApiErrorBody,
  AvailabilityDTO,
  CourseDetailDTO,
  CourseSummaryDTO,
  EnrollmentDTO,
  HelpRequestDTO,
  PlanDTO,
  StudentDTO,
} from "../../shared/api-types"
import { supabase } from "./supabase"

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // supabase-js renueva el token si está por vencer; la API lo valida en cada petición.
  const { data: session } = await supabase.auth.getSession()
  const headers: Record<string, string> = {}
  if (body !== undefined) headers["Content-Type"] = "application/json"
  if (session.session) headers.Authorization = `Bearer ${session.session.access_token}`

  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "No pudimos conectarnos con el servidor. Revisá tu conexión.")
  }

  const data = (await response.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null
  if (!response.ok) {
    // Token rechazado: la sesión local ya no sirve, así que se cierra y la app vuelve al login.
    if (response.status === 401 && session.session) void supabase.auth.signOut()
    throw new ApiError(response.status, data?.error ?? "Ocurrió un error inesperado")
  }
  return data as T
}

export const api = {
  me: () => request<StudentDTO>("GET", "/me"),
  courses: () => request<{ courses: CourseSummaryDTO[] }>("GET", "/courses").then((r) => r.courses),
  course: (slug: string) => request<CourseDetailDTO>("GET", `/courses/${encodeURIComponent(slug)}`),
  enroll: (courseSlug: string, acceptedTerms: boolean) =>
    request<EnrollmentDTO>("POST", "/enrollments", { courseSlug, acceptedTerms }),
  currentEnrollment: () => request<EnrollmentDTO>("GET", "/enrollments/current"),
  setActivityProgress: (activityId: string, progressPercent: number) =>
    request<EnrollmentDTO>("PUT", `/activities/${encodeURIComponent(activityId)}/progress`, {
      progressPercent,
    }),
  availability: () => request<AvailabilityDTO>("GET", "/availability"),
  saveAvailability: (weekStart: string, days: { dayOfWeek: number; minutes: number }[]) =>
    request<AvailabilityDTO>("PUT", "/availability", { weekStart, days }),
  plan: () => request<PlanDTO>("GET", "/plan"),
  createPlan: (weekStart: string) => request<PlanDTO>("POST", "/plan", { weekStart }),
  createHelpRequest: (input: { question: string; isPrivate: boolean; activityId?: string }) =>
    request<HelpRequestDTO>("POST", "/help-requests", input),
}
