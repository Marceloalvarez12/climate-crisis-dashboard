import { z } from "zod"
import { apiSuccess, apiError } from "@/lib/services/api-response"
import { CONFIG } from "@/lib/config"
import { isNonReportIncident } from "@/lib/types"

export const dynamic = "force-dynamic"

const WINDOW_HOURS: Record<string, number> = {
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
}

const PublicIncidentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(CONFIG.INCIDENTS.MAX_PAGE_SIZE).default(CONFIG.INCIDENTS.PUBLIC_PAGE_SIZE),
  offset: z.coerce.number().int().min(0).max(50_000).default(0),
  window: z.enum(["24h", "7d", "30d", "all"]).default("all"),
  sort: z.enum(["recent", "severity", "affected"]).default("recent"),
  tipo: z.enum(["flood", "fire", "storm", "looting", "violence", "accident", "general"]).optional(),
  severidad: z.enum(["critical", "high", "medium", "low"]).optional(),
  fuente: z.enum(["citizen", "social", "sensor", "camera"]).optional(),
  q: z.string().trim().max(120).optional(),
})

/**
 * GET /api/public/incidentes
 *
 * Endpoint público paginado y de solo lectura para el mapa ciudadano (/mapa).
 * Devuelve únicamente los campos necesarios para dibujar marcadores:
 * NO expone fuente_detalles crudos (datos de autores, razonamiento de IA,
 * corroboraciones ni claves on-chain internas).
 */
export async function GET(request?: Request) {
  const url = request ? new URL(request.url) : new URL("http://localhost/api/public/incidentes")
  const rawParams = Object.fromEntries(url.searchParams.entries())
  const parsed = PublicIncidentsQuerySchema.safeParse(rawParams)
  if (!parsed.success) {
    return apiError("Parámetros de consulta inválidos", 400)
  }
  const { limit, offset, window: timeWindow, sort, tipo, severidad, fuente, q } = parsed.data
  const sinceIso = timeWindow !== "all"
    ? new Date(Date.now() - WINDOW_HOURS[timeWindow] * 60 * 60 * 1000).toISOString()
    : undefined

  try {
    const { getDb } = await import("@/lib/db")
    const db = await getDb()

    const filterOpts = {
      estado: "activo",
      onlyReports: true,
      sinceIso,
      tipo,
      severidad,
      fuente,
      search: q || undefined,
    }

    const [data, total] = await Promise.all([
      db.listIncidents({ ...filterOpts, sortBy: sort, limit, offset }),
      db.countIncidents(filterOpts),
    ])

    const incidents = data.filter(i => !isNonReportIncident(i)).map((i) => {
      const analysis = i.fuente_detalles?.ai_analysis as Record<string, unknown> | undefined
      const rawSummary = i.fuente !== "citizen" && typeof analysis?.summary === "string" ? analysis.summary.trim() : ""
      return {
        id:                 i.id,
        tipo:               i.tipo,
        severidad:          i.severidad,
        ubicacion:          i.fuente === "citizen" ? "Reporte ciudadano · zona aproximada" : i.ubicacion,
        latitud:            i.fuente === "citizen" ? Math.round(i.latitud * 100) / 100 : i.latitud,
        longitud:           i.fuente === "citizen" ? Math.round(i.longitud * 100) / 100 : i.longitud,
        personas_afectadas: i.personas_afectadas,
        fuente:             i.fuente,
        // Las detecciones sociales aún no validadas se señalan al público
        pendiente_validacion: i.fuente === "social" && i.fuente_detalles?.validated !== true,
        resumen:            rawSummary ? rawSummary.slice(0, 200) : undefined,
        created_at:         i.created_at,
      }
    })

    const hasMore = offset + incidents.length < total

    return apiSuccess(
      {
        updatedAt: new Date().toISOString(),
        incidents,
        total,
        limit,
        offset,
        hasMore,
        nextOffset: hasMore ? offset + incidents.length : null,
      },
      200,
    )
  } catch (err) {
    console.error("[Public incidents] Unavailable:", err)
    return apiError("No se pudieron cargar los incidentes", 503)
  }
}
