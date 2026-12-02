import type { CourseDetailDTO, CourseSummaryDTO, StudentDTO } from "../shared/api-types.js"
import { db, must } from "./db.js"
import { HttpError } from "./http.js"

interface CourseRow {
  id: string
  slug: string
  subject: string
  title: string
  level: string
  duration_weeks: number
  summary: string
  description: string
  modality: string
  rating: number
  students_count: number
  topics: string[]
}

const SUMMARY_COLUMNS =
  "id, slug, subject, title, level, duration_weeks, summary, description, modality, rating, students_count, topics"

const toSummary = (row: CourseRow, enrolled: boolean): CourseSummaryDTO => ({
  id: row.id,
  slug: row.slug,
  subject: row.subject,
  title: row.title,
  level: row.level,
  durationWeeks: row.duration_weeks,
  summary: row.summary,
  rating: Number(row.rating),
  studentsCount: row.students_count,
  enrolled,
})

export async function listCourses(student: StudentDTO): Promise<CourseSummaryDTO[]> {
  const [rows, enrollments] = await Promise.all([
    db().from("courses").select(SUMMARY_COLUMNS).order("sort_order").order("title"),
    db().from("enrollments").select("course_id").eq("student_id", student.id),
  ])
  const enrolledIds = new Set(
    (must(enrollments) as { course_id: string }[]).map((e) => e.course_id),
  )
  return (must(rows) as CourseRow[]).map((row) => toSummary(row, enrolledIds.has(row.id)))
}

export async function getCourse(student: StudentDTO, slug: string): Promise<CourseDetailDTO> {
  const course = must(
    await db().from("courses").select(SUMMARY_COLUMNS).eq("slug", slug).maybeSingle(),
  ) as CourseRow | null
  if (!course) throw new HttpError(404, "Curso no encontrado")

  const [units, enrollment] = await Promise.all([
    db()
      .from("course_units")
      .select("position, title, short_title")
      .eq("course_id", course.id)
      .order("position"),
    db()
      .from("enrollments")
      .select("id")
      .eq("student_id", student.id)
      .eq("course_id", course.id)
      .maybeSingle(),
  ])

  return {
    ...toSummary(course, must(enrollment) !== null),
    description: course.description,
    modality: course.modality,
    topics: course.topics,
    units: (
      must(units) as { position: number; title: string; short_title: string }[]
    ).map((u) => ({ position: u.position, title: u.title, shortTitle: u.short_title })),
  }
}
