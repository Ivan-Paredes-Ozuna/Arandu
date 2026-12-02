import type {
  ActivityKind,
  ActivityProgressDTO,
  EnrollmentDTO,
  StudentDTO,
  UnitProgressDTO,
} from "../shared/api-types.js"
import { db, must } from "./db.js"
import { HttpError } from "./http.js"

interface EnrollmentRow {
  id: string
  enrolled_at: string
  course: {
    id: string
    slug: string
    subject: string
    title: string
    level: string
    duration_weeks: number
  }
}

interface UnitRow {
  position: number
  title: string
  activities: {
    id: string
    position: number
    title: string
    kind: ActivityKind
    duration_min: number
  }[]
}

interface ProgressRow {
  activity_id: string
  progress_percent: number
  last_activity_at: string
}

/** Elige qué actividad conviene retomar: la última si quedó incompleta, si no la siguiente pendiente. */
export function pickNextActivity(
  ordered: ActivityProgressDTO[],
  last: ActivityProgressDTO | null,
): ActivityProgressDTO | null {
  if (last && last.progressPercent < 100) return last
  const pending = ordered.filter((a) => a.progressPercent < 100)
  if (pending.length === 0) return null
  const lastIndex = last ? ordered.findIndex((a) => a.id === last.id) : -1
  return pending.find((a) => ordered.indexOf(a) > lastIndex) ?? pending[0]
}

export async function buildEnrollment(
  student: StudentDTO,
  enrollmentId: string,
): Promise<EnrollmentDTO> {
  const enrollment = must(
    await db()
      .from("enrollments")
      .select("id, enrolled_at, course:courses(id, slug, subject, title, level, duration_weeks)")
      .eq("id", enrollmentId)
      .eq("student_id", student.id)
      .maybeSingle(),
  ) as EnrollmentRow | null
  if (!enrollment) throw new HttpError(404, "Inscripción no encontrada")

  const [unitsResult, progressResult] = await Promise.all([
    db()
      .from("course_units")
      .select("position, title, activities(id, position, title, kind, duration_min)")
      .eq("course_id", enrollment.course.id)
      .order("position"),
    db()
      .from("activity_progress")
      .select("activity_id, progress_percent, last_activity_at")
      .eq("enrollment_id", enrollment.id),
  ])
  const unitRows = must(unitsResult) as UnitRow[]
  const progressByActivity = new Map(
    (must(progressResult) as ProgressRow[]).map((p) => [p.activity_id, p]),
  )

  const units: UnitProgressDTO[] = unitRows.map((unit) => ({
    position: unit.position,
    title: unit.title,
    activities: [...unit.activities]
      .sort((a, b) => a.position - b.position)
      .map((a) => ({
        id: a.id,
        title: a.title,
        kind: a.kind,
        durationMin: a.duration_min,
        unitPosition: unit.position,
        unitTitle: unit.title,
        progressPercent: progressByActivity.get(a.id)?.progress_percent ?? 0,
        lastActivityAt: progressByActivity.get(a.id)?.last_activity_at ?? null,
      })),
  }))

  const ordered = units.flatMap((u) => u.activities)
  const touched = ordered.filter((a) => a.lastActivityAt !== null)
  const lastActivity =
    touched.sort((a, b) => Date.parse(b.lastActivityAt!) - Date.parse(a.lastActivityAt!))[0] ?? null
  const progressPercent =
    ordered.length === 0
      ? 0
      : Math.round(ordered.reduce((sum, a) => sum + a.progressPercent, 0) / ordered.length)

  return {
    id: enrollment.id,
    enrolledAt: enrollment.enrolled_at,
    student,
    course: {
      id: enrollment.course.id,
      slug: enrollment.course.slug,
      subject: enrollment.course.subject,
      title: enrollment.course.title,
      level: enrollment.course.level,
      durationWeeks: enrollment.course.duration_weeks,
    },
    progressPercent,
    lastActivity,
    nextActivity: pickNextActivity(ordered, lastActivity),
    units,
  }
}

/** Inscripción "actual": el curso con el que el estudiante interactuó más recientemente. */
export async function findCurrentEnrollmentId(student: StudentDTO): Promise<string | null> {
  const row = must(
    await db()
      .from("enrollments")
      .select("id")
      .eq("student_id", student.id)
      .eq("status", "active")
      .order("last_accessed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as { id: string } | null
  return row?.id ?? null
}

export async function getCurrentEnrollment(student: StudentDTO): Promise<EnrollmentDTO> {
  const id = await findCurrentEnrollmentId(student)
  if (!id) throw new HttpError(404, "Todavía no estás inscripto en ningún curso")
  return buildEnrollment(student, id)
}

/** Marca la inscripción como la más recientemente usada (pasa a ser el "curso actual"). */
async function touchEnrollment(enrollmentId: string): Promise<void> {
  must(
    await db()
      .from("enrollments")
      .update({ last_accessed_at: new Date().toISOString() })
      .eq("id", enrollmentId),
  )
}

/** Inscribe al estudiante. Es idempotente: si ya estaba inscripto devuelve la inscripción existente. */
export async function enroll(
  student: StudentDTO,
  courseSlug: string,
  acceptedTerms: boolean,
): Promise<{ enrollment: EnrollmentDTO; created: boolean }> {
  if (!acceptedTerms) throw new HttpError(400, "Tenés que aceptar los términos del curso")
  const course = must(
    await db().from("courses").select("id").eq("slug", courseSlug).maybeSingle(),
  ) as { id: string } | null
  if (!course) throw new HttpError(404, "Curso no encontrado")

  const existing = must(
    await db()
      .from("enrollments")
      .select("id")
      .eq("student_id", student.id)
      .eq("course_id", course.id)
      .maybeSingle(),
  ) as { id: string } | null
  if (existing) {
    await touchEnrollment(existing.id)
    return { enrollment: await buildEnrollment(student, existing.id), created: false }
  }

  const inserted = must(
    await db()
      .from("enrollments")
      .upsert(
        { student_id: student.id, course_id: course.id, accepted_terms: true },
        { onConflict: "student_id,course_id" },
      )
      .select("id")
      .single(),
  ) as { id: string }
  return { enrollment: await buildEnrollment(student, inserted.id), created: true }
}

/** Registra el avance (0–100) de una actividad del estudiante y devuelve la inscripción actualizada. */
export async function setActivityProgress(
  student: StudentDTO,
  activityId: string,
  progressPercent: number,
): Promise<EnrollmentDTO> {
  const activity = must(
    await db()
      .from("activities")
      .select("id, unit:course_units(course_id)")
      .eq("id", activityId)
      .maybeSingle(),
  ) as { id: string; unit: { course_id: string } } | null
  if (!activity) throw new HttpError(404, "Actividad no encontrada")

  const enrollment = must(
    await db()
      .from("enrollments")
      .select("id")
      .eq("student_id", student.id)
      .eq("course_id", activity.unit.course_id)
      .maybeSingle(),
  ) as { id: string } | null
  if (!enrollment) throw new HttpError(403, "No estás inscripto en el curso de esta actividad")

  const now = new Date().toISOString()
  must(
    await db()
      .from("activity_progress")
      .upsert(
        {
          enrollment_id: enrollment.id,
          activity_id: activityId,
          progress_percent: progressPercent,
          completed_at: progressPercent === 100 ? now : null,
          last_activity_at: now,
        },
        { onConflict: "enrollment_id,activity_id" },
      ),
  )
  await touchEnrollment(enrollment.id)
  return buildEnrollment(student, enrollment.id)
}
