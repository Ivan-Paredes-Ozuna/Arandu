// Función serverless de Vercel para las rutas de un solo segmento (/api/me,
// /api/courses, /api/plan, ...). Las rutas anidadas tienen su propio archivo.
import { vercelHandler } from "../server/vercel.js"

export default vercelHandler
