import { z } from "zod"
import { getDb } from "@/lib/db"
import { PUBLIC_APP_URL, toPublicShareIncident, type PublicShareIncident } from "@/lib/public-incident"
import {
  buildRssFeedXml,
  getRegionBySlug,
  haversineKm,
  matchesRegion,
  meetsMinimumSeverity,
} from "@/lib/regions"
import { apiError } from "@/lib/services/api-response"

export const dynamic = "force-dynamic"

const FeedQuerySchema = z.object({
  format: z.enum(["rss", "json"]).default("rss"),
  region: z.string().trim().max(80).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  km: z.coerce.number().int().min(5).max(2500).default(100),
  minSeverity: z.enum(["low", "medium", "high", "critical"]).default("low"),
  tipo: z.enum(["flood", "fire", "storm", "looting", "violence", "accident", "general"]).optional(),
  limit: z.coerce.number().int().min(1).max(150).default(50),
})

export async function GET(request?: Request) {
  const url = request ? new URL(request.url) : new URL(`${PUBLIC_APP_URL}/api/public/feed`)
  const parsed = FeedQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()))
  if (!parsed.success) {
    return apiError("Parámetros de feed inválidos", 400)
  }

  const { format, region, lat, lng, km, minSeverity, tipo, limit } = parsed.data
  const hasPointFilter = lat !== undefined && lng !== undefined
  if ((lat !== undefined) !== (lng !== undefined)) {
    return apiError("Debés indicar lat y lng juntos para filtrar por radio", 400)
  }

  const selectedRegion = region ? getRegionBySlug(region) : null

  try {
    const db = await getDb()
    const rawRows = await db.listIncidents({
      estado: "activo",
      onlyReports: true,
      tipo,
      sortBy: "recent",
      limit: 350,
    })

    const filtered = rawRows
      .map((row) => toPublicShareIncident(row))
      .filter((item): item is PublicShareIncident => {
        if (!item) return false
        if (!meetsMinimumSeverity(item.severidad, minSeverity)) return false
        if (hasPointFilter) {
          return haversineKm(lat!, lng!, item.latitud, item.longitud) <= km
        }
        if (selectedRegion) {
          return matchesRegion(item.latitud, item.longitud, selectedRegion)
        }
        return true
      })
      .slice(0, limit)

    const scopeLabel = hasPointFilter
      ? `Radio ${km} km (${lat!.toFixed(2)}°, ${lng!.toFixed(2)}°)`
      : selectedRegion
        ? selectedRegion.name
        : "Panorama Global"

    const feedTitle = `Zntinel · Alertas activas — ${scopeLabel}`
    const feedDesc = `Alertas oficiales verificadas y reportes ciudadanos activos en Zntinel (${scopeLabel}). Privacidad ciudadana protegida.`
    const selfUrl = `${PUBLIC_APP_URL}/api/public/feed${url.search}`

    if (format === "json") {
      const totalAffected = filtered.reduce((sum, i) => sum + i.personasAfectadas, 0)
      return Response.json(
        {
          version: "https://jsonfeed.org/version/1.1",
          title: feedTitle,
          home_page_url: `${PUBLIC_APP_URL}/situacion${selectedRegion ? `?region=${selectedRegion.slug}` : ""}`,
          feed_url: selfUrl,
          description: feedDesc,
          updated_at: new Date().toISOString(),
          total_incidents: filtered.length,
          total_affected_people: totalAffected,
          items: filtered.map((item) => ({
            id: item.id,
            url: `${PUBLIC_APP_URL}/seguimiento/${encodeURIComponent(item.id)}`,
            title: `${item.tipoLabel} (${item.severidadLabel}) — ${item.ubicacion}`,
            content_text: [
              item.fuenteLabel,
              item.personasAfectadas > 0
                ? `${item.personasAfectadas.toLocaleString("es-AR")} personas afectadas`
                : null,
              item.resumen || null,
            ]
              .filter(Boolean)
              .join(" · "),
            date_published: item.createdAt,
            tags: [item.tipo, item.severidad, item.fuente],
            _zntinel: {
              tipo: item.tipo,
              severidad: item.severidad,
              latitud: item.latitud,
              longitud: item.longitud,
              personas_afectadas: item.personasAfectadas,
              pendiente_validacion: item.pendienteValidacion,
            },
          })),
        },
        {
          headers: {
            "Cache-Control": "public, max-age=60, s-maxage=120",
          },
        },
      )
    }

    const xml = buildRssFeedXml({
      title: feedTitle,
      description: feedDesc,
      feedUrl: selfUrl,
      siteUrl: PUBLIC_APP_URL,
      items: filtered,
    })

    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=120",
      },
    })
  } catch {
    return apiError("Feed temporalmente no disponible", 503)
  }
}
