import { HttpError } from "./http.js"

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Zona horaria con la que se decide "esta semana" (Paraguay por defecto). */
const timeZone = () => process.env.APP_TIMEZONE || "America/Asuncion"

function parseIsoDate(value: string): Date | null {
  if (!DATE_RE.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date
}

/** Lunes (YYYY-MM-DD) de la semana que contiene a `date`. */
function mondayOf(date: Date): string {
  const isoDay = date.getUTCDay() === 0 ? 7 : date.getUTCDay()
  const monday = new Date(date.getTime() - (isoDay - 1) * 86_400_000)
  return monday.toISOString().slice(0, 10)
}

export function currentWeekStart(now = new Date()): string {
  // "en-CA" formatea como YYYY-MM-DD
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone() }).format(now)
  return mondayOf(parseIsoDate(today)!)
}

/** Valida un `weekStart` recibido del cliente; sin valor usa la semana actual. */
export function resolveWeekStart(input: string | null | undefined): string {
  if (!input) return currentWeekStart()
  const date = parseIsoDate(input)
  if (!date) throw new HttpError(400, "weekStart debe tener formato YYYY-MM-DD")
  if (mondayOf(date) !== input) throw new HttpError(400, "weekStart debe ser un lunes")
  return input
}
