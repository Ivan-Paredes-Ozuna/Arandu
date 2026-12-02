import { z } from "zod"
import type { HelpRequestDTO, StudentDTO } from "../shared/api-types.js"
import { db, must } from "./db.js"
import { findCurrentEnrollmentId } from "./enrollments.js"
import { HttpError } from "./http.js"

export const helpRequestSchema = z.object({
  question: z.string().trim().min(5, "Contanos tu duda con un poco más de detalle").max(2000),
  isPrivate: z.boolean().default(false),
  activityId: z.guid().optional(),
})

export async function createHelpRequest(
  student: StudentDTO,
  input: z.infer<typeof helpRequestSchema>,
): Promise<HelpRequestDTO> {
  const enrollmentId = await findCurrentEnrollmentId(student)

  let courseId: string | null = null
  if (enrollmentId) {
    const enrollment = must(
      await db().from("enrollments").select("course_id").eq("id", enrollmentId).single(),
    ) as { course_id: string }
    courseId = enrollment.course_id
  }

  // La actividad solo se guarda si pertenece al curso actual; si no, se ignora.
  let activityId: string | null = null
  if (input.activityId && courseId) {
    const activity = must(
      await db()
        .from("activities")
        .select("id, unit:course_units(course_id)")
        .eq("id", input.activityId)
        .maybeSingle(),
    ) as { id: string; unit: { course_id: string } } | null
    if (!activity) throw new HttpError(404, "Actividad no encontrada")
    if (activity.unit.course_id === courseId) activityId = activity.id
  }

  const row = must(
    await db()
      .from("help_requests")
      .insert({
        student_id: student.id,
        course_id: courseId,
        activity_id: activityId,
        question: input.question,
        is_private: input.isPrivate,
      })
      .select("id, created_at")
      .single(),
  ) as { id: string; created_at: string }
  return { id: row.id, createdAt: row.created_at }
}
