import { z } from "zod"
import type { ActivityKind, AvailabilityDTO, PlanDTO, StudentDTO } from "../shared/api-types.js"
import { db, must } from "./db.js"
import { resolveWeekStart } from "./dates.js"
import { buildEnrollment, findCurrentEnrollmentId } from "./enrollments.js"
import { HttpError } from "./http.js"
import { planWeek } from "./planner.js"

const DEFAULT_NOTE = "sin bloque"

export const availabilitySchema = z.object({
  weekStart: z.string().optional(),
  days: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(1).max(7),
        minutes: z.number().int().min(0).max(480),
        note: z.string().trim().max(80).optional(),
      }),
    )
    .min(1)
    .max(7),
})

function toAvailability(
  weekStart: string,
  rows: { day_of_week: number; minutes: number; note: string }[],
): AvailabilityDTO {
  const byDay = new Map(rows.map((r) => [r.day_of_week, r]))
  const days = Array.from({ length: 7 }, (_, i) => {
    const row = byDay.get(i + 1)
    return { dayOfWeek: i + 1, minutes: row?.minutes ?? 0, note: row?.note ?? DEFAULT_NOTE }
  })
  return { weekStart, days, totalMinutes: days.reduce((sum, d) => sum + d.minutes, 0) }
}

export async function getAvailability(
  student: StudentDTO,
  weekParam: string | null,
): Promise<AvailabilityDTO> {
  const weekStart = resolveWeekStart(weekParam)
  const rows = must(
    await db()
      .from("weekly_availability")
      .select("day_of_week, minutes, note")
      .eq("student_id", student.id)
      .eq("week_start", weekStart),
  ) as { day_of_week: number; minutes: number; note: string }[]
  return toAvailability(weekStart, rows)
}

export async function saveAvailability(
  student: StudentDTO,
  input: z.infer<typeof availabilitySchema>,
): Promise<AvailabilityDTO> {
  const weekStart = resolveWeekStart(input.weekStart)
  const previous = await getAvailability(student, weekStart)
  const notes = new Map(previous.days.map((d) => [d.dayOfWeek, d.note]))

  // Un día repetido en el pedido se queda con el último valor.
  const byDay = new Map(input.days.map((d) => [d.dayOfWeek, d]))
  const rows = [...byDay.values()].map((d) => ({
    student_id: student.id,
    week_start: weekStart,
    day_of_week: d.dayOfWeek,
    minutes: d.minutes,
    note: d.note ?? notes.get(d.dayOfWeek) ?? DEFAULT_NOTE,
  }))
  must(
    await db().from("weekly_availability").upsert(rows, {
      onConflict: "student_id,week_start,day_of_week",
    }),
  )
  return getAvailability(student, weekStart)
}

interface PlanItemRow {
  position: number
  day_of_week: number
  minutes: number
  activity: { id: string; title: string; kind: ActivityKind }
}

export async function getPlan(student: StudentDTO, weekParam: string | null): Promise<PlanDTO> {
  const weekStart = resolveWeekStart(weekParam)
  const enrollmentId = await findCurrentEnrollmentId(student)
  if (!enrollmentId) throw new HttpError(404, "Todavía no estás inscripto en ningún curso")

  const plan = must(
    await db()
      .from("study_plans")
      .select("id, enrollment:enrollments(course:courses(title))")
      .eq("enrollment_id", enrollmentId)
      .eq("week_start", weekStart)
      .maybeSingle(),
  ) as { id: string; enrollment: { course: { title: string } } } | null
  if (!plan) throw new HttpError(404, "Todavía no armaste el plan de esta semana")

  const items = must(
    await db()
      .from("study_plan_items")
      .select("position, day_of_week, minutes, activity:activities(id, title, kind)")
      .eq("plan_id", plan.id)
      .order("position"),
  ) as unknown as PlanItemRow[]

  return {
    weekStart,
    courseTitle: plan.enrollment.course.title,
    items: items.map((i) => ({
      dayOfWeek: i.day_of_week,
      activityId: i.activity.id,
      activityTitle: i.activity.title,
      kind: i.activity.kind,
      minutes: i.minutes,
    })),
    totalMinutes: items.reduce((sum, i) => sum + i.minutes, 0),
  }
}

/** Genera (y reemplaza) el plan de la semana para la inscripción actual según el tiempo declarado. */
export async function generatePlan(student: StudentDTO, weekParam: string | null): Promise<PlanDTO> {
  const weekStart = resolveWeekStart(weekParam)
  const enrollmentId = await findCurrentEnrollmentId(student)
  if (!enrollmentId) throw new HttpError(404, "Todavía no estás inscripto en ningún curso")

  const [enrollment, availability] = await Promise.all([
    buildEnrollment(student, enrollmentId),
    getAvailability(student, weekStart),
  ])
  if (availability.totalMinutes === 0) {
    throw new HttpError(422, "Indicá al menos un bloque de tiempo para armar el plan")
  }
  const items = planWeek(
    enrollment.units.flatMap((u) => u.activities),
    enrollment.nextActivity?.id ?? null,
    availability.days,
  )
  if (items.length === 0) {
    throw new HttpError(422, "No quedan actividades pendientes en este curso")
  }

  must(
    await db().rpc("replace_study_plan", {
      p_enrollment_id: enrollmentId,
      p_week_start: weekStart,
      p_items: items,
    }),
  )
  return getPlan(student, weekStart)
}
