// Contrato de la API: lo usan el servidor (api/, server/) y la interfaz (src/).
// Solo tipos: no debe tener código en tiempo de ejecución.

export type ActivityKind = "video" | "exercise" | "practice"

export interface StudentDTO {
  id: string
  fullName: string
  email: string
}

export interface CourseSummaryDTO {
  id: string
  slug: string
  subject: string
  title: string
  level: string
  durationWeeks: number
  summary: string
  rating: number
  studentsCount: number
  /** true si el estudiante que consulta ya está inscripto en el curso */
  enrolled: boolean
}

export interface CourseDetailDTO extends CourseSummaryDTO {
  description: string
  modality: string
  topics: string[]
  units: { position: number; title: string; shortTitle: string }[]
}

export interface ActivityProgressDTO {
  id: string
  title: string
  kind: ActivityKind
  durationMin: number
  unitPosition: number
  unitTitle: string
  progressPercent: number
  lastActivityAt: string | null
}

export interface UnitProgressDTO {
  position: number
  title: string
  activities: ActivityProgressDTO[]
}

export interface EnrollmentDTO {
  id: string
  enrolledAt: string
  student: StudentDTO
  course: Pick<CourseSummaryDTO, "id" | "slug" | "subject" | "title" | "level" | "durationWeeks">
  /** 0–100, promedio del avance de todas las actividades del curso */
  progressPercent: number
  /** Última actividad con la que interactuó el estudiante */
  lastActivity: ActivityProgressDTO | null
  /** Actividad que conviene retomar o empezar ahora */
  nextActivity: ActivityProgressDTO | null
  units: UnitProgressDTO[]
}

export interface AvailabilityDayDTO {
  /** 1 = lunes … 7 = domingo */
  dayOfWeek: number
  minutes: number
  note: string
}

export interface AvailabilityDTO {
  /** Lunes de la semana, YYYY-MM-DD */
  weekStart: string
  days: AvailabilityDayDTO[]
  totalMinutes: number
}

export interface PlanItemDTO {
  dayOfWeek: number
  activityId: string
  activityTitle: string
  kind: ActivityKind
  minutes: number
}

export interface PlanDTO {
  weekStart: string
  courseTitle: string
  items: PlanItemDTO[]
  totalMinutes: number
}

export interface HelpRequestDTO {
  id: string
  createdAt: string
}

export interface ApiErrorBody {
  error: string
}
