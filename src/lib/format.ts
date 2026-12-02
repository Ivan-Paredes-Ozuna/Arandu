import type { ActivityKind } from "../../shared/api-types"

export const DAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

export const KIND_LABEL: Record<ActivityKind, string> = {
  video: "Video",
  exercise: "Ejercicio",
  practice: "Práctica",
}

/** "Video: JOIN en SQL"; si el título ya empieza con el tipo ("Ejercicio guiado") no se repite. */
export const activityLabel = (kind: ActivityKind, title: string) => {
  const label = KIND_LABEL[kind]
  return title.toLowerCase().startsWith(label.toLowerCase()) ? title : `${label}: ${title}`
}

export function initials(fullName: string): string {
  const letters = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
  return letters.join("") || "?"
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "Hace 6 días" */
export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "Todavía sin actividad"
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (minutes < 60) return "Hace unos minutos"
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Hace ${plural(hours, "hora", "horas")}`
  return `Hace ${plural(Math.floor(hours / 24), "día", "días")}`
}

export function daysSince(iso: string | null, now = Date.now()): number {
  return iso ? Math.floor((now - Date.parse(iso)) / 86_400_000) : Infinity
}

/** 252 segundos → "00:04:12" */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

/** Minutos que faltan de una actividad, redondeados hacia arriba. */
export const minutesLeft = (durationMin: number, progressPercent: number) =>
  Math.ceil((durationMin * (100 - progressPercent)) / 100)
