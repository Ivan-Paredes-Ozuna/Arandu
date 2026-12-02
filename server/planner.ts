// Reparto de actividades pendientes en los bloques de tiempo disponibles.
// Función pura (sin base de datos) para poder probarla de forma aislada.

export interface PlannerActivity {
  id: string
  durationMin: number
  progressPercent: number
}

export interface PlannerBlock {
  dayOfWeek: number
  minutes: number
}

export interface PlannedItem {
  dayOfWeek: number
  activityId: string
  minutes: number
}

/**
 * Llena cada bloque del día, de lunes a domingo, con las actividades pendientes.
 * - Empieza por `startActivityId` (la que conviene retomar) y sigue en el orden del curso;
 *   al terminar el curso vuelve a las pendientes anteriores.
 * - Una actividad puede partirse en varios bloques: lo que importa es el tiempo restante.
 * - Nunca asigna más minutos que los disponibles ni más que lo que falta de la actividad.
 */
export function planWeek(
  orderedActivities: PlannerActivity[],
  startActivityId: string | null,
  blocks: PlannerBlock[],
): PlannedItem[] {
  const pending = orderedActivities
    .map((a) => ({
      id: a.id,
      remaining: Math.ceil((a.durationMin * (100 - a.progressPercent)) / 100),
    }))
    .filter((a) => a.remaining > 0)

  const startIndex = Math.max(
    0,
    pending.findIndex((a) => a.id === startActivityId),
  )
  const queue = [...pending.slice(startIndex), ...pending.slice(0, startIndex)]

  const items: PlannedItem[] = []
  const days = blocks
    .filter((b) => b.minutes > 0)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)

  for (const day of days) {
    let free = day.minutes
    while (free > 0 && queue.length > 0) {
      const current = queue[0]
      const minutes = Math.min(free, current.remaining)
      items.push({ dayOfWeek: day.dayOfWeek, activityId: current.id, minutes })
      free -= minutes
      current.remaining -= minutes
      if (current.remaining === 0) queue.shift()
    }
    if (queue.length === 0) break
  }
  return items
}
