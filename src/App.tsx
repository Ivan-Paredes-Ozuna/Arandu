import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import type {
  ActivityKind,
  AvailabilityDayDTO,
  EnrollmentDTO,
  StudentDTO,
} from "../shared/api-types"
import Login from "./Login"
import { ApiError, api } from "./lib/api"
import { supabase } from "./lib/supabase"
import { useSession } from "./lib/use-session"
import {
  DAY_NAMES,
  activityLabel,
  clock,
  daysSince,
  initials,
  minutesLeft,
  timeAgo,
} from "./lib/format"
import { useAsync, type AsyncState } from "./lib/use-async"

type Screen = "catalogo" | "detalle" | "inscripcion" | "confirmacion" | "cursado" | "progreso" | "semana" | "plan" | "ayuda"

const StudentContext = createContext<StudentDTO | null>(null)

/* ------------------------------------------------------------------ */
/* Estructura común                                                    */
/* ------------------------------------------------------------------ */

function Navbar({
  active,
  go,
  sticky = false,
}: {
  active: "cursos" | "progreso" | "ayuda"
  go: (screen: Screen) => void
  sticky?: boolean
}) {
  const student = useContext(StudentContext)
  return (
    <nav className={`navbar${sticky ? " navbar-sticky" : ""}`}>
      <div className="nav-left">
        <button className="logo" onClick={() => go("catalogo")}>
          Arandú
        </button>
        <button
          className={active === "cursos" ? "active" : ""}
          onClick={() => go("catalogo")}
        >
          Cursos
        </button>
        <button
          className={active === "progreso" ? "active" : ""}
          onClick={() => go("progreso")}
        >
          Mi progreso
        </button>
        <button
          className={active === "ayuda" ? "active" : ""}
          onClick={() => go("ayuda")}
        >
          Ayuda
        </button>
      </div>
      <div className="profile">
        <span className="avatar">{student ? initials(student.fullName) : ""}</span>
        <span>{student?.fullName ?? ""}</span>
        <button className="logout" onClick={() => void supabase.auth.signOut()}>
          Salir
        </button>
      </div>
    </nav>
  )
}

function Shell({
  active,
  go,
  children,
  long = false,
}: {
  active: "cursos" | "progreso" | "ayuda"
  go: (screen: Screen) => void
  children: ReactNode
  long?: boolean
}) {
  return (
    <div className={`shell ${long ? "long-screen" : ""}`}>
      <Navbar active={active} go={go} sticky={long} />
      {children}
    </div>
  )
}

function Button({
  children,
  onClick,
  kind = "primary",
  className = "",
  disabled = false,
}: {
  children: ReactNode
  onClick?: () => void
  kind?: "primary" | "secondary" | "coral"
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      className={`btn btn-${kind} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

function ProgressBar({
  value,
  teal = false,
  animated = false,
}: {
  value: number
  teal?: boolean
  animated?: boolean
}) {
  return (
    <div className="progress-track">
      <div
        className={`progress-fill${teal ? " teal" : ""}${animated ? " animated" : ""}`}
        style={{ width: `${value}%` }}
      />
    </div>
  )
}

function CourseSprite({ kind }: { kind: "book" | "clock" | "progress" | "help" }) {
  return (
    <span className={`course-sprite sprite-${kind}`} aria-hidden="true">
      <img src="/assets/cursado-77e3d.png" alt="" />
    </span>
  )
}

/** Muestra "Cargando…", el error con "Reintentar", o el contenido cuando los datos llegaron. */
function Loaded<T>({
  result,
  page = false,
  notFound,
  children,
}: {
  result: { state: AsyncState<T>; reload: () => void }
  /** Envolver los estados de carga/error en <main className="page"> (cuando el contenido trae su propio <main>) */
  page?: boolean
  /** Qué mostrar si la API responde 404 (ej. todavía no hay inscripción): un estado vacío en vez de un error */
  notFound?: ReactNode
  children: (data: T) => ReactNode
}) {
  const { state, reload } = result
  if (state.status === "ready") return <>{children(state.data)}</>

  const empty =
    state.status === "error" && notFound && state.error instanceof ApiError && state.error.status === 404

  const message = empty ? (
    notFound
  ) : state.status === "loading" ? (
      <div className="status-message" role="status">
        Cargando…
      </div>
    ) : (
      <div className="status-message error" role="alert">
        <span>{state.error.message}</span>
        <Button kind="secondary" onClick={reload}>
          Reintentar
        </Button>
      </div>
    )
  return page ? <main className="page">{message}</main> : message
}

function EmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message: string
  actionLabel: string
  onAction: () => void
}) {
  return (
    <div className="status-message">
      <span>{message}</span>
      <Button onClick={onAction}>{actionLabel}</Button>
    </div>
  )
}

const noEnrollment = (go: (s: Screen) => void) => (
  <EmptyState
    message="Todavía no estás inscripto en ningún curso."
    actionLabel="Explorar cursos"
    onAction={() => go("catalogo")}
  />
)

/* ------------------------------------------------------------------ */
/* Catálogo y detalle                                                  */
/* ------------------------------------------------------------------ */

function Catalogo({
  go,
  onOpenCourse,
}: {
  go: (s: Screen) => void
  onOpenCourse: (slug: string) => void
}) {
  const [filter, setFilter] = useState("Informática")
  const filters = ["Todos", "Informática", "Cortos", "Con ayuda"]
  const courses = useAsync(() => api.courses())
  return (
    <Shell active="cursos" go={go}>
      <main className="page catalog-page">
        <h1>Explorá cursos</h1>
        <p className="lead">
          Elegí un curso para ver la información y empezar a cursar.
          Presentación en tarjetas para exploración visual.
        </p>
        <div className="filters">
          {filters.map((item) => (
            <button
              key={item}
              className={filter === item ? "selected" : ""}
              onClick={() => setFilter(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <Loaded result={courses}>
          {(list) => (
            <div className="course-grid">
              {list.map((course) => {
                const state = course.enrolled ? "enrolled" : ""
                return (
                  <article className={`course-card ${state}`} key={course.id}>
                    <div className={`course-cover ${state}`}>{course.subject}</div>
                    <h2>{course.title}</h2>
                    <p>{course.summary}</p>
                    <div className="course-footer">
                      <span>★ {course.rating.toFixed(1)}</span>
                      <Button onClick={() => onOpenCourse(course.slug)}>Ver detalles</Button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </Loaded>
      </main>
    </Shell>
  )
}

function Detalle({ go, slug }: { go: (s: Screen) => void; slug: string }) {
  const course = useAsync(() => api.course(slug), [slug])
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Ya inscripto: lo marca como "curso actual" (la API es idempotente) y entra a cursar */
  const continueCourse = async () => {
    setOpening(true)
    setError(null)
    try {
      await api.enroll(slug, true)
      go("cursado")
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos abrir el curso")
      setOpening(false)
    }
  }

  return (
    <Shell active="cursos" go={go}>
      <Loaded result={course} page>
        {(c) => (
          <main className="page detail-page">
            <div className="detail-art">
              <div className="cover-large">
                <span className="db-icon">
                  <img src="/assets/detalle-e5b95.svg" alt="" />
                </span>
                <strong>{c.subject} · portada</strong>
              </div>
              <div className="topic-row">
                {c.topics.map((topic) => (
                  <span key={topic}>{topic}</span>
                ))}
              </div>
            </div>
            <section className="detail-info">
              <h1>{c.title}</h1>
              <p className="rating">
                <span>★</span> {c.rating.toFixed(1)} · {c.studentsCount} estudiantes · Nivel{" "}
                {c.level.toLowerCase()}
              </p>
              <p className="description">{c.description}</p>
              <div className="info-card">
                <p>
                  <strong>Duración:</strong> {c.durationWeeks} semanas
                </p>
                <p>
                  <strong>Unidades:</strong> {c.units.map((u) => u.shortTitle).join(" · ")}
                </p>
                <p>
                  <strong>Modalidad:</strong> {c.modality}
                </p>
              </div>
              {c.enrolled && (
                <p className="form-success" role="status">
                  Ya estás inscripto en este curso.
                </p>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="actions">
                {c.enrolled ? (
                  <Button kind="coral" onClick={continueCourse} disabled={opening}>
                    {opening ? "Abriendo…" : "Continuar curso"}
                  </Button>
                ) : (
                  <Button kind="coral" onClick={() => go("inscripcion")}>
                    Me inscribo
                  </Button>
                )}
                <Button kind="secondary" onClick={() => go("catalogo")}>
                  Volver al catálogo
                </Button>
              </div>
            </section>
          </main>
        )}
      </Loaded>
    </Shell>
  )
}

/* ------------------------------------------------------------------ */
/* Inscripción                                                         */
/* ------------------------------------------------------------------ */

function Stepper() {
  return (
    <div className="stepper">
      <span className="step muted">1</span>
      <span>Selección</span>
      <i>—</i>
      <span className="step current">2</span>
      <strong>Inscripción</strong>
      <i>—</i>
      <span className="step muted">3</span>
      <span>Cursado</span>
    </div>
  )
}

function FormField({
  label,
  value,
  help,
}: {
  label: string
  value: string
  help: string
}) {
  return (
    <label className="form-field">
      <span>
        {label} <b>*</b>
      </span>
      <input value={value} readOnly />
      <small>{help}</small>
    </label>
  )
}

function Inscripcion({
  go,
  slug,
  onEnrolled,
}: {
  go: (s: Screen) => void
  slug: string
  onEnrolled: (enrollment: EnrollmentDTO) => void
}) {
  const student = useContext(StudentContext)
  const course = useAsync(() => api.course(slug), [slug])
  const [accepted, setAccepted] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setSubmitting(true)
    setError(null)
    try {
      onEnrolled(await api.enroll(slug, accepted))
      go("confirmacion")
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos completar la inscripción")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Shell active="cursos" go={go}>
      <main className="page enroll-page">
        <Stepper />
        <Loaded result={course}>
          {(c) => (
            <div className="enroll-cols">
              <section className="form-card">
                <div>
                  <h1>Completá tu inscripción</h1>
                  <p className="lead">
                    Solo pedimos los datos necesarios para inscribirte. No hay pago
                    en este recorrido.
                  </p>
                </div>
                <FormField
                  label="Nombre y apellido"
                  value={student?.fullName ?? ""}
                  help="Usá tu nombre completo como figura en tus documentos."
                />
                <FormField
                  label="Correo institucional"
                  value={student?.email ?? ""}
                  help="Debe ser tu correo institucional (ej. nombre@estudiante.edu)."
                />
                <FormField
                  label="Confirmá el curso"
                  value={`${c.title} — ${c.durationWeeks} semanas`}
                  help="Verificá que sea el curso que querés cursar."
                />
                <button
                  className={`consent ${accepted ? "checked" : ""}`}
                  onClick={() => setAccepted(!accepted)}
                >
                  <span className="checkbox">{accepted ? "✓" : ""}</span>
                  <span>
                    <strong>Acepto los términos del curso *</strong>
                    <small>
                      Al continuar, confirmás que leíste y aceptás las{" "}
                      <u>condiciones del curso</u>.
                    </small>
                  </span>
                </button>
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="actions">
                  <Button
                    kind="coral"
                    onClick={submit}
                    disabled={!accepted || submitting || !student}
                  >
                    {submitting ? "Inscribiendo…" : "Confirmar inscripción"}
                  </Button>
                  <Button kind="secondary" onClick={() => go("detalle")}>
                    Cancelar
                  </Button>
                </div>
              </section>
              <aside className="summary">
                <h2>Resumen</h2>
                <div className="summary-course">
                  <span className="summary-icon">
                    <img src="/assets/inscripcion-6fc27.png" alt="" />
                  </span>
                  <span>
                    <strong>{c.title}</strong>
                    <small>
                      {c.level} · {c.durationWeeks} semanas
                    </small>
                  </span>
                </div>
                <hr />
                <div className="no-cost">
                  ◇ <strong>Costo en este flujo: sin pago</strong>
                </div>
                <hr />
                <strong>Con este curso vas a:</strong>
                {[
                  "Acceso inmediato al contenido",
                  "Plan adaptable a tu tiempo",
                  "Ayuda dentro de la plataforma",
                ].map((text) => (
                  <div className="benefit" key={text}>
                    <span>✓</span>
                    {text}
                  </div>
                ))}
              </aside>
            </div>
          )}
        </Loaded>
      </main>
    </Shell>
  )
}

function Confirmacion({
  go,
  enrollment,
}: {
  go: (s: Screen) => void
  enrollment: EnrollmentDTO | null
}) {
  const result = useAsync(
    () => (enrollment ? Promise.resolve(enrollment) : api.currentEnrollment()),
    [enrollment],
  )
  return (
    <Shell active="progreso" go={go}>
      <Loaded result={result} page>
        {(e) => (
          <main className="page confirmation-page">
            <section className="confirmation-card">
              <div className="success-pill">
                <b>✓</b> Inscripción exitosa
              </div>
              <h1>Ya estás en {e.course.title}</h1>
              <p className="confirmation-lead">
                La acción se completó. Podés empezar a cursar ahora o ir a Mi
                progreso.
              </p>
              <div className="confirm-summary">
                <strong>{e.course.title}</strong>
                <div>
                  <span>Estado:</span>
                  <i>Inscripto</i>
                </div>
                <div>
                  <span>Progreso:</span>
                  <b>{e.progressPercent} %</b>
                  <ProgressBar value={e.progressPercent} />
                </div>
                <div>
                  <span>Siguiente actividad:</span>
                  <b>
                    {e.nextActivity
                      ? `${e.nextActivity.title} (${e.nextActivity.durationMin} min)`
                      : "Completaste todas las actividades"}
                  </b>
                </div>
              </div>
              <p className="hint">
                Podés empezar ahora o retomar más tarde desde Mi progreso.
              </p>
              <div className="actions">
                <Button kind="coral" onClick={() => go("cursado")}>
                  Empezar a cursar
                </Button>
                <Button kind="secondary" onClick={() => go("progreso")}>
                  Ir a Mi progreso
                </Button>
              </div>
            </section>
          </main>
        )}
      </Loaded>
    </Shell>
  )
}

/* ------------------------------------------------------------------ */
/* Cursado y progreso                                                  */
/* ------------------------------------------------------------------ */

function CourseCompleted({ go }: { go: (s: Screen) => void }) {
  return (
    <main className="page">
      <div className="status-message">
        <span>¡Completaste todas las actividades de este curso!</span>
        <Button onClick={() => go("progreso")}>Ir a Mi progreso</Button>
      </div>
    </main>
  )
}

function Cursado({ go }: { go: (s: Screen) => void }) {
  const enrollment = useAsync(() => api.currentEnrollment())
  /** Inscripción devuelta por la API al guardar: evita volver a pedirla y que parpadee la pantalla */
  const [fresh, setFresh] = useState<EnrollmentDTO | null>(null)
  /** Actividad elegida en el menú (para repasar una ya vista); null = la que toca ahora */
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [justDone, setJustDone] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const markDone = async (activityId: string, title: string) => {
    setSaving(true)
    setError(null)
    try {
      const updated = await api.setActivityProgress(activityId, 100)
      setFresh(updated)
      setSelectedId(null) // pasa a la siguiente actividad pendiente
      setJustDone(title)
      window.scrollTo({ top: 0 })
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos guardar tu avance")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Shell active="progreso" go={go}>
      <Loaded result={enrollment} page notFound={noEnrollment(go)}>
        {(loaded) => {
          const e = fresh ?? loaded
          const next = e.nextActivity
          if (!next) return <CourseCompleted go={go} />

          // Las actividades se habilitan en orden: las vistas y la que toca ahora.
          const ordered = e.units.flatMap((u) => u.activities)
          const nextIndex = ordered.findIndex((a) => a.id === next.id)
          const unlocked = (id: string) => {
            const index = ordered.findIndex((a) => a.id === id)
            return ordered[index].progressPercent === 100 || index <= nextIndex
          }
          const selected = selectedId ? ordered.find((a) => a.id === selectedId) : undefined
          const activity = selected && unlocked(selected.id) ? selected : next
          const reviewing = activity.progressPercent === 100
          const elapsed = activity.durationMin * 60 * (activity.progressPercent / 100)
          return (
            <div className="course-layout">
              <aside className="course-sidebar">
                <h2 className="course-sidebar-title">Contenidos</h2>
                <div className="course-resume">
                  <CourseSprite kind="book" />
                  <span>
                    <strong>Continuás en la unidad {activity.unitPosition}</strong>
                    <small>{e.course.title}</small>
                  </span>
                </div>
                <div className="course-unit-list">
                  {e.units.map((unit) => {
                    const currentUnit = unit.position === activity.unitPosition
                    return (
                      <div className="course-unit-group" key={unit.position}>
                        <div className={`course-unit${currentUnit ? " course-unit-active" : ""}`}>
                          {unit.position}. {unit.title}
                        </div>
                        <ul className="course-activities">
                          {unit.activities.map((a) => {
                            const done = a.progressPercent === 100
                            const locked = !unlocked(a.id)
                            const current = a.id === activity.id
                            const state = done ? "done" : locked ? "locked" : "open"
                            return (
                              <li key={a.id}>
                                <button
                                  type="button"
                                  className={`course-activity ${state}${current ? " current" : ""}`}
                                  disabled={locked}
                                  aria-current={current ? "step" : undefined}
                                  title={locked ? "Se habilita al terminar la actividad anterior" : undefined}
                                  onClick={() => {
                                    setSelectedId(a.id)
                                    setJustDone(null)
                                  }}
                                >
                                  <span className="course-activity-mark" aria-hidden="true">
                                    {done ? "✓" : current ? "▶" : locked ? "·" : "○"}
                                  </span>
                                  <span className="course-activity-title">{a.title}</span>
                                  <small>{a.durationMin} min</small>
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )
                  })}
                </div>
              </aside>
              <main className="course-main">
                <header className="course-heading">
                  <h1>{activityLabel(activity.kind, activity.title)}</h1>
                  <p>
                    Unidad {activity.unitPosition} · {activity.durationMin} min ·{" "}
                    {e.course.title}
                  </p>
                </header>
                <div className="course-player">
                  <span>▶</span>
                  <small>
                    {clock(elapsed)} / {clock(activity.durationMin * 60)}
                  </small>
                </div>
                <div className="course-activity-progress">
                  <strong>
                    Progreso de la actividad · <b>{activity.progressPercent} %</b>
                  </strong>
                  <ProgressBar value={activity.progressPercent} teal />
                  <span className="course-time-left">
                    <CourseSprite kind="clock" />
                    {reviewing
                      ? "Ya completaste esta actividad"
                      : `Te faltan ${minutesLeft(activity.durationMin, activity.progressPercent)} min aprox.`}
                  </span>
                </div>
                {justDone && (
                  <p className="form-success" role="status">
                    Marcaste «{justDone}» como vista. Ya se habilitó la siguiente actividad.
                  </p>
                )}
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="course-actions">
                  {reviewing ? (
                    <Button
                      onClick={() => {
                        setSelectedId(null)
                        setJustDone(null)
                      }}
                    >
                      Seguir con la siguiente
                    </Button>
                  ) : (
                    <Button onClick={() => markDone(activity.id, activity.title)} disabled={saving}>
                      {saving ? "Guardando…" : "✓ Marcar como vista"}
                    </Button>
                  )}
                  <Button kind="secondary" onClick={() => go("progreso")}>
                    <CourseSprite kind="progress" />
                    Volver a Mi progreso
                  </Button>
                  <Button kind="secondary" onClick={() => go("ayuda")}>
                    <CourseSprite kind="help" />
                    Pedir ayuda
                  </Button>
                </div>
              </main>
            </div>
          )
        }}
      </Loaded>
    </Shell>
  )
}

function MiProgreso({ go }: { go: (s: Screen) => void }) {
  const enrollment = useAsync(() => api.currentEnrollment())
  return (
    <Shell active="progreso" go={go}>
      <Loaded result={enrollment} page notFound={noEnrollment(go)}>
        {(e) => {
          const last = e.lastActivity
          const next = e.nextActivity
          // Sin actividad previa (inscripción nueva) no hay nada que "retomar"
          const idle = last?.lastActivityAt != null && daysSince(last.lastActivityAt) >= 3
          return (
            <main className="page progress-page">
              <section className="progress-main">
                <div className="progress-title">
                  <span>Curso actual</span>
                  <h1>{e.course.title}</h1>
                </div>
                <div className="panel">
                  <small>Progreso del curso</small>
                  <b className="percent">{e.progressPercent}%</b>
                  <ProgressBar value={e.progressPercent} animated />
                </div>
                <div className="panel">
                  <small>Última actividad realizada</small>
                  {last ? (
                    <>
                      <div className="last-row">
                        <strong>
                          Unidad {last.unitPosition} · {last.unitTitle} — {last.title}
                        </strong>
                        <i className={last.progressPercent < 100 ? "" : "done"}>
                          {last.progressPercent < 100 ? "Incompleto" : "Completa"}
                        </i>
                      </div>
                      <span className="muted-text">{timeAgo(last.lastActivityAt)}</span>
                    </>
                  ) : (
                    <span className="muted-text">Todavía no empezaste ninguna actividad.</span>
                  )}
                </div>
                {idle && (
                  <div className="notice">
                    <div>
                      <span className="notice-icon">
                        <img src="/assets/progreso-10f49.svg" alt="" />
                      </span>
                      <b>AVISO</b>
                    </div>
                    <p>
                      Llevás varios días sin continuar. Si el tiempo cambió, podés
                      reorganizar tu plan.
                    </p>
                  </div>
                )}
              </section>
              <aside className="progress-side">
                <div className="panel recommended">
                  <small>Próxima actividad recomendada</small>
                  {next ? (
                    <>
                      <h2>{activityLabel(next.kind, next.title)}</h2>
                      <strong>Duración estimada: {next.durationMin} min</strong>
                      <p>Bloque corto para retomar sin sobrecarga.</p>
                      <Button className="full" onClick={() => go("cursado")}>
                        <img src="/assets/progreso-0b0bd.svg" alt="" /> Retomar ahora
                      </Button>
                    </>
                  ) : (
                    <p>¡Completaste todas las actividades de este curso!</p>
                  )}
                  <Button
                    className="full"
                    kind="secondary"
                    onClick={() => go("semana")}
                  >
                    Organizar mi tiempo
                  </Button>
                </div>
                <div className="panel help-panel">
                  <strong>¿Tenés una duda?</strong>
                  <p>Pedí ayuda sin salir de la plataforma.</p>
                  <Button
                    className="full"
                    kind="secondary"
                    onClick={() => go("ayuda")}
                  >
                    <img src="/assets/progreso-b237d.svg" alt="" /> Pedir ayuda
                  </Button>
                </div>
              </aside>
            </main>
          )
        }}
      </Loaded>
    </Shell>
  )
}

/* ------------------------------------------------------------------ */
/* Organizar la semana y plan                                          */
/* ------------------------------------------------------------------ */

/** Minutos que suman o restan los botones + y −; el máximo por día coincide con el de la base (0–480) */
const MINUTES_STEP = 5
const MAX_MINUTES = 480
const clampMinutes = (n: number) => Math.min(MAX_MINUTES, Math.max(0, n))

function OrganizarSemana({ go }: { go: (s: Screen) => void }) {
  const availability = useAsync(() => api.availability())
  return (
    <Shell active="progreso" go={go} long>
      <Loaded result={availability} page>
        {(data) => (
          <WeekPlanner
            weekStart={data.weekStart}
            initialDays={data.days}
            go={go}
          />
        )}
      </Loaded>
    </Shell>
  )
}

function WeekPlanner({
  weekStart,
  initialDays,
  go,
}: {
  weekStart: string
  initialDays: AvailabilityDayDTO[]
  go: (s: Screen) => void
}) {
  const [days, setDays] = useState(initialDays)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const total = days.reduce((sum, d) => sum + d.minutes, 0)

  const setMinutes = (dayOfWeek: number, minutes: number) =>
    setDays((current) =>
      current.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, minutes: clampMinutes(minutes) } : d)),
    )

  const adapt = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.saveAvailability(
        weekStart,
        days.map(({ dayOfWeek, minutes }) => ({ dayOfWeek, minutes })),
      )
      await api.createPlan(weekStart)
      go("plan")
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos armar tu plan")
      setBusy(false)
    }
  }

  return (
    <main className="page week-page">
      <div>
        <h1>¿Cuánto tiempo podés estudiar esta semana?</h1>
        <p className="lead">
          Indicá bloques cortos y fragmentados. No hace falta una hora
          seguida: 10–20 minutos también cuentan. Escribí los minutos de cada
          día o usá los botones + y − para ajustarlos.
        </p>
      </div>
      <div className="day-list">
        {days.map((day) => {
          const name = DAY_NAMES[day.dayOfWeek - 1]
          return (
            <div className="day-row" key={day.dayOfWeek}>
              <span>
                <strong>{name}</strong>
                <small>{day.note}</small>
              </span>
              <div className={`minutes-stepper${day.minutes === 0 ? " empty" : ""}`}>
                <button
                  type="button"
                  onClick={() => setMinutes(day.dayOfWeek, day.minutes - MINUTES_STEP)}
                  disabled={day.minutes <= 0}
                  aria-label={`${name}: restar ${MINUTES_STEP} minutos`}
                >
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={day.minutes === 0 ? "" : String(day.minutes)}
                  onChange={(event) =>
                    setMinutes(
                      day.dayOfWeek,
                      Number.parseInt(event.target.value.replace(/\D/g, "").slice(0, 3), 10) || 0,
                    )
                  }
                  onFocus={(event) => event.target.select()}
                  aria-label={`${name}: minutos de estudio`}
                />
                <span aria-hidden="true">min</span>
                <button
                  type="button"
                  onClick={() => setMinutes(day.dayOfWeek, day.minutes + MINUTES_STEP)}
                  disabled={day.minutes >= MAX_MINUTES}
                  aria-label={`${name}: sumar ${MINUTES_STEP} minutos`}
                >
                  +
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <div className="week-total">
        <span>Total declarado esta semana</span>
        <strong>{total} min (fragmentados)</strong>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <Button onClick={adapt} disabled={busy || total === 0}>
          {busy ? "Armando tu plan…" : "Adaptar mi plan"}
        </Button>
        <Button kind="secondary" onClick={() => go("progreso")}>
          Cancelar
        </Button>
      </div>
    </main>
  )
}

const KIND_ICON: Record<ActivityKind, string> = {
  video: "/assets/plan-b8e44.svg",
  exercise: "/assets/plan-39b74.svg",
  practice: "/assets/plan-89b1c.svg",
}

function PlanAdaptado({ go }: { go: (s: Screen) => void }) {
  const plan = useAsync(() => api.plan())
  return (
    <Shell active="cursos" go={go}>
      <Loaded
        result={plan}
        page
        notFound={
          <EmptyState
            message="Todavía no armaste el plan de esta semana."
            actionLabel="Organizar mi tiempo"
            onAction={() => go("semana")}
          />
        }
      >
        {(p) => (
          <main className="page plan-page">
            <div className="system-badge">
              <img src="/assets/plan-e5767.svg" alt="" />
              Respuesta del sistema
            </div>
            <div>
              <h1>Adaptamos el curso a tu tiempo</h1>
              <p className="lead">
                No necesitás recuperar todo de una sola vez. Distribuimos
                actividades cortas en tus bloques disponibles.
              </p>
            </div>
            <div className="plan-list">
              {p.items.map((item, index) => (
                <div className="plan-row" key={`${item.dayOfWeek}-${item.activityId}-${index}`}>
                  <span>
                    <small>{DAY_NAMES[item.dayOfWeek - 1]}</small>
                    <strong>{activityLabel(item.kind, item.activityTitle)}</strong>
                  </span>
                  <b>
                    <img src={KIND_ICON[item.kind]} alt="" />
                    {item.minutes} min
                  </b>
                </div>
              ))}
            </div>
            <div className="plan-note">
              <strong>
                <img src="/assets/plan-7cf04.svg" alt="" />
                No necesitás recuperar todo de una sola vez.
              </strong>
              <p>
                El plan prioriza bloques cortos para sostener el ritmo y la
                motivación.
              </p>
            </div>
            <div className="actions">
              <Button onClick={() => go("cursado")}>
                Empezar primera actividad
              </Button>
              <Button kind="secondary" onClick={() => go("semana")}>
                Volver a editar tiempos
              </Button>
            </div>
          </main>
        )}
      </Loaded>
    </Shell>
  )
}

/* ------------------------------------------------------------------ */
/* Ayuda                                                               */
/* ------------------------------------------------------------------ */

function Ayuda({ go }: { go: (s: Screen) => void }) {
  const [privateQuestion, setPrivateQuestion] = useState(false)
  const [question, setQuestion] = useState("")
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const send = async () => {
    setSending(true)
    setFeedback(null)
    try {
      await api.createHelpRequest({ question, isPrivate: privateQuestion })
      setQuestion("")
      setFeedback({
        ok: true,
        text: privateQuestion
          ? "Recibimos tu consulta. Solo la verá tu tutor y te responderá dentro de la plataforma."
          : "Recibimos tu duda. Vas a ver la respuesta dentro de la plataforma.",
      })
    } catch (e) {
      setFeedback({
        ok: false,
        text: e instanceof Error ? e.message : "No pudimos enviar tu consulta",
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <Shell active="ayuda" go={go} long>
      <main className="page help-page">
        <h1>¿Necesitás ayuda?</h1>
        <p className="lead">
          Resolvé la duda acá, sin abandonar la plataforma ni buscar en otros
          lados.
        </p>
        <label className="question-box">
          <span>Escribí tu duda</span>
          <textarea
            placeholder="Ej.: No entiendo la diferencia entre INNER JOIN y LEFT JOIN..."
            value={question}
            maxLength={2000}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </label>
        <Button
          className="full search-button"
          onClick={send}
          disabled={sending || question.trim().length < 5}
        >
          <img src="/assets/ayuda-75dfa.svg" alt="" />
          {sending ? "Enviando…" : "Buscar explicación"}
        </Button>
        {feedback && (
          <div
            className={`status-message ${feedback.ok ? "success" : "error"}`}
            role={feedback.ok ? "status" : "alert"}
          >
            {feedback.text}
          </div>
        )}
        <section className="other-help">
          <span>Otras formas de ayuda (dentro de la plataforma)</span>
          <button>
            <i>
              <img src="/assets/ayuda-90859.svg" alt="" />
            </i>
            <strong>Ver dudas similares</strong>
            <b>→</b>
          </button>
          <button>
            <i>
              <img src="/assets/ayuda-75325.svg" alt="" />
            </i>
            <strong>Preguntar al tutor</strong>
            <b>→</b>
          </button>
        </section>
        <button
          className="privacy"
          onClick={() => setPrivateQuestion(!privateQuestion)}
        >
          <span className={`checkbox ${privateQuestion ? "checked" : ""}`}>
            {privateQuestion ? "✓" : ""}
          </span>
          Enviar la consulta de forma privada (solo visible para el tutor)
        </button>
        <Button kind="secondary" onClick={() => go("cursado")}>
          Volver al curso
        </Button>
      </main>
    </Shell>
  )
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

/** Puerta de entrada: sin sesión se muestra el login; con sesión, la plataforma. */
export default function App() {
  const auth = useSession()
  if (auth.status === "loading") {
    return (
      <div className="login-page">
        <div className="status-message" role="status">
          Cargando…
        </div>
      </div>
    )
  }
  if (auth.status === "signedOut") return <Login />
  // `key`: al cambiar de usuario se descarta todo el estado de la plataforma.
  return <Platform key={auth.session.user.id} />
}

function Platform() {
  const [screen, setScreen] = useState<Screen>("catalogo")
  const [visible, setVisible] = useState(true)
  const [courseSlug, setCourseSlug] = useState("bases-de-datos")
  const [enrollment, setEnrollment] = useState<EnrollmentDTO | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const me = useAsync(() => api.me())

  const go = (next: Screen) => {
    if (next === screen) return
    setVisible(false)
    timer.current = window.setTimeout(() => {
      setScreen(next)
      window.scrollTo({ top: 0 })
      setVisible(true)
    }, 200)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const views: Record<Screen, () => ReactNode> = {
    catalogo: () => (
      <Catalogo
        go={go}
        onOpenCourse={(slug) => {
          setCourseSlug(slug)
          go("detalle")
        }}
      />
    ),
    detalle: () => <Detalle go={go} slug={courseSlug} />,
    inscripcion: () => <Inscripcion go={go} slug={courseSlug} onEnrolled={setEnrollment} />,
    confirmacion: () => <Confirmacion go={go} enrollment={enrollment} />,
    cursado: () => <Cursado go={go} />,
    progreso: () => <MiProgreso go={go} />,
    semana: () => <OrganizarSemana go={go} />,
    plan: () => <PlanAdaptado go={go} />,
    ayuda: () => <Ayuda go={go} />,
  }

  return (
    <StudentContext.Provider value={me.state.status === "ready" ? me.state.data : null}>
      <div className={`app-frame ${visible ? "visible" : "hidden"}`}>
        {views[screen]()}
      </div>
    </StudentContext.Provider>
  )
}
