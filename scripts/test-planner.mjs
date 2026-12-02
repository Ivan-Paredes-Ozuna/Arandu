// Pruebas del planificador semanal (sin base de datos). Requiere Node >= 22.18
// (ejecuta TypeScript directamente).   pnpm test
import assert from "node:assert/strict"
import { planWeek } from "../server/planner.ts"

const activities = [
  { id: "a1", durationMin: 12, progressPercent: 100 },
  { id: "a2", durationMin: 10, progressPercent: 0 },
  { id: "a3", durationMin: 12, progressPercent: 35 }, // faltan ceil(7.8) = 8 min
  { id: "a4", durationMin: 15, progressPercent: 0 },
  { id: "a5", durationMin: 30, progressPercent: 0 },
]

const tests = {
  "empieza por la actividad a retomar y parte actividades entre bloques"() {
    const plan = planWeek(activities, "a3", [
      { dayOfWeek: 1, minutes: 20 },
      { dayOfWeek: 3, minutes: 10 },
    ])
    assert.deepEqual(plan, [
      { dayOfWeek: 1, activityId: "a3", minutes: 8 },
      { dayOfWeek: 1, activityId: "a4", minutes: 12 },
      { dayOfWeek: 3, activityId: "a4", minutes: 3 },
      { dayOfWeek: 3, activityId: "a5", minutes: 7 },
    ])
  },
  "ignora días sin minutos y ordena por día"() {
    const plan = planWeek(activities, "a3", [
      { dayOfWeek: 6, minutes: 8 },
      { dayOfWeek: 2, minutes: 0 },
      { dayOfWeek: 4, minutes: 4 },
    ])
    assert.deepEqual(
      plan.map((p) => [p.dayOfWeek, p.activityId, p.minutes]),
      [
        [4, "a3", 4],
        [6, "a3", 4],
        [6, "a4", 4],
      ],
    )
  },
  "al terminar el curso vuelve a las pendientes anteriores"() {
    const plan = planWeek(activities, "a5", [{ dayOfWeek: 1, minutes: 60 }])
    assert.deepEqual(
      plan.map((p) => [p.activityId, p.minutes]),
      [
        ["a5", 30],
        ["a2", 10],
        ["a3", 8],
        ["a4", 12],
      ],
    )
  },
  "no asigna más de lo que falta ni de lo disponible"() {
    const plan = planWeek(activities, null, [{ dayOfWeek: 1, minutes: 480 }])
    const pendingTotal = 10 + 8 + 15 + 30
    assert.equal(
      plan.reduce((sum, p) => sum + p.minutes, 0),
      pendingTotal,
    )
    assert.ok(!plan.some((p) => p.activityId === "a1"), "no planifica actividades completas")
  },
  "sin actividades pendientes devuelve un plan vacío"() {
    assert.deepEqual(
      planWeek([{ id: "a1", durationMin: 10, progressPercent: 100 }], "a1", [
        { dayOfWeek: 1, minutes: 30 },
      ]),
      [],
    )
  },
}

let failed = 0
for (const [name, run] of Object.entries(tests)) {
  try {
    run()
    console.log(`✓ ${name}`)
  } catch (error) {
    failed++
    console.error(`✗ ${name}\n  ${error.message}`)
  }
}
process.exit(failed ? 1 : 0)
