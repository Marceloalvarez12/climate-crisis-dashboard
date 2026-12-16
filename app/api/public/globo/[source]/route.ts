import { SaxesParser } from "saxes"
import { z } from "zod"
import { CONFIG } from "@/lib/config"
import { getPool } from "@/lib/postgres"
import { fetchEnsoLatamSnapshot } from "@/lib/enso-latam"
import type { GlobeEvent, Source } from "@/lib/globe-data"

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), next: { revalidate: 300 } })
  if (!response.ok) throw new Error("Feed unavailable")
  return response
}

const point = z.object({ type: z.literal("Point"), coordinates: z.array(z.number()).min(2) })
const quake = z.object({
  id: z.string(), geometry: point,
  properties: z.object({
    place: z.string().nullable(),
    mag: z.number(),
    time: z.number(),
    type: z.string(),
    felt: z.number().nullable().optional(),
  }),
})
async function usgs(): Promise<GlobeEvent[]> {
  const res = await download("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson")
  const { features } = z.object({ features: z.array(quake) }).parse(await res.json())
  return features.filter(e => e.properties.type === "earthquake" && e.properties.mag >= 4.5)
    .map(({ id, geometry: { coordinates: [lng, lat] }, properties: p }) => {
      const felt = typeof p.felt === "number" && p.felt > 0 ? Math.round(p.felt) : 0
      return {
        lat, lng, title: `Sismo M${p.mag.toFixed(1)} · ${p.place || "Zona sin nombre"}`,
        date: new Date(p.time).toISOString(),
        url: "https://earthquake.usgs.gov/earthquakes/eventpage/" + encodeURIComponent(id),
        affectedPeople: felt > 0 ? felt : undefined,
        impact: felt === 1 ? "1 persona reportó sentirlo" : felt > 1 ? `${felt.toLocaleString("es-AR")} personas reportaron sentirlo` : "Sin reportes de percepción ciudadana",
      }
    })
}

const natural = z.object({
  id: z.string(), title: z.string(), categories: z.array(z.object({ id: z.string() })),
  geometry: z.array(z.unknown()),
})
async function nasa(): Promise<GlobeEvent[]> {
  const res = await download("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=wildfires,volcanoes&days=30")
  const { events } = z.object({ events: z.array(natural) }).parse(await res.json())
  const position = point.extend({ date: z.string() })
  return events.flatMap(event => {
    const latest = event.geometry.map(g => position.safeParse(g)).filter(g => g.success)
      .map(g => g.data).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0]
    if (!latest) return []
    const [lng, lat] = latest.coordinates
    const kind = event.categories.some(c => c.id === "wildfires") ? "Incendio" : "Volcán"
    return [{ lng, lat, title: kind + " · " + event.title.replace(/^Wildfire /i, ""),
      date: latest.date, url: "https://eonet.gsfc.nasa.gov/api/v3/events/" + encodeURIComponent(event.id),
      impact: "Detección satelital · sin cifra de afectados" }]
  })
}

function parseGdacsPopulation(attrValue: string | undefined, text: string | undefined): { count: number; label: string } {
  const direct = attrValue ? Number(attrValue) : NaN
  if (Number.isFinite(direct) && direct > 0) {
    const count = Math.round(direct)
    return { count, label: count === 1 ? "1 persona afectada (est. GDACS)" : `${count.toLocaleString("es-AR")} personas afectadas (est. GDACS)` }
  }
  const stormMatch = text?.match(/\((\d[\d,]*)\s+in\s+Tropical\s+Storm\)/i)
  if (stormMatch) {
    const exposed = Number(stormMatch[1].replaceAll(",", ""))
    if (Number.isFinite(exposed) && exposed > 0) {
      const n = Math.round(exposed)
      return { count: n, label: n === 1 ? "1 persona expuesta (GDACS)" : `${n.toLocaleString("es-AR")} personas expuestas (GDACS)` }
    }
  }
  return { count: 0, label: "Sin población afectada reportada" }
}

async function gdacs(): Promise<GlobeEvent[]> {
  const xml = await (await download("https://www.gdacs.org/xml/rss_7d.xml")).text()
  const parser = new SaxesParser()
  const alerts = new Map<string, GlobeEvent>()
  let fields: Record<string, string> | undefined
  let popValue: string | undefined
  let tag = ""
  let channel = false
  parser.on("opentag", node => {
    tag = node.name
    if (tag === "channel") channel = true
    if (tag === "item") {
      fields = Object.create(null)
      popValue = undefined
    }
    if (fields && tag === "gdacs:population" && typeof node.attributes.value === "string") {
      popValue = node.attributes.value
    }
  })
  function append(value: string) {
    if (fields && tag) fields[tag] = (fields[tag] || "") + value
  }
  parser.on("text", append)
  parser.on("cdata", append)
  parser.on("closetag", node => {
    tag = ""
    if (node.name !== "item" || !fields) return
    const item = fields
    const currentPopValue = popValue
    fields = undefined
    popValue = undefined
    const type = item["gdacs:eventtype"], id = item["gdacs:eventid"]
    if (!["FL", "TC"].includes(type) || !/^\d+$/.test(id)) return
    const date = item["gdacs:datemodified"] || item.pubDate
    const key = type + id
    if (!Number.isFinite(Date.parse(date)) || Date.parse(alerts.get(key)?.date || "") >= Date.parse(date)) return
    const country = item["gdacs:country"]?.trim()
    const baseName = item["gdacs:eventname"]?.trim() || country || id
    const displayName = country && !baseName.toLowerCase().includes(country.toLowerCase()) ? `${baseName} (${country})` : baseName
    const pop = parseGdacsPopulation(currentPopValue, item["gdacs:population"])
    alerts.set(key, {
      lat: parseFloat(item["geo:lat"]), lng: parseFloat(item["geo:long"]),
      title: (type === "TC" ? "Ciclón · " : "Inundación · ") + displayName,
      date: new Date(date).toISOString(),
      url: `https://www.gdacs.org/report.aspx?eventtype=${type}&eventid=${id}`,
      affectedPeople: pop.count > 0 ? pop.count : undefined,
      impact: pop.label,
    })
  })
  parser.write(xml).close()
  if (!channel) throw new Error("Invalid RSS")
  return [...alerts.values()]
}

async function local(): Promise<{ events: GlobeEvent[]; total: number }> {
  const labels: Record<string, string> = { fire: "Incendio", flood: "Inundación", storm: "Tormenta",
    accident: "Accidente", violence: "Violencia", looting: "Saqueo", general: "Otro incidente" }
  const whereClause = `
    WHERE estado = 'activo'
      AND NOT (fuente_detalles @> '{"simulated":true}' OR fuente_detalles @> '{"simulation_engine":true}')
      AND NOT (fuente = 'sensor' AND COALESCE(fuente_detalles->>'source_api', '') IN ('usgs', 'eonet'))`
  const [{ rows }, countResult] = await Promise.all([
    getPool().query<{
      id: string
      latitud: number
      longitud: number
      tipo: string
      ubicacion: string
      personas_afectadas: number
      fuente: string
      fuente_detalles: Record<string, unknown> | null
      created_at: Date
    }>(`
      SELECT id, latitud, longitud, tipo, ubicacion, personas_afectadas, fuente, fuente_detalles, created_at
      FROM incidentes
      ${whereClause}
      ORDER BY CASE severidad WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC, created_at DESC
      LIMIT $1`, [CONFIG.INCIDENTS.GLOBE_LOCAL_LIMIT]),
    getPool().query<{ total: number }>(`SELECT count(*)::int AS total FROM incidentes ${whereClause}`),
  ])
  const events = rows.map(row => {
    const isCitizen = row.fuente === "citizen"
    const pending = row.fuente === "social" && row.fuente_detalles?.validated !== true
    const place = isCitizen ? "Zona aproximada" : `${row.ubicacion}${pending ? " (en verificación)" : ""}`
    const affected = row.personas_afectadas > 0 ? row.personas_afectadas : 0
    return {
      lat: isCitizen ? Math.round(row.latitud * 100) / 100 : row.latitud,
      lng: isCitizen ? Math.round(row.longitud * 100) / 100 : row.longitud,
      title: `${labels[row.tipo] || "Incidente"} · ${place}`,
      date: row.created_at.toISOString(),
      url: "/mapa?incidente=" + encodeURIComponent(row.id),
      affectedPeople: affected > 0 ? affected : undefined,
      impact: affected === 1 ? "1 persona afectada" : affected > 1 ? `${affected.toLocaleString("es-AR")} personas afectadas` : "Sin evacuados reportados",
    }
  })
  return { events, total: countResult.rows[0]?.total ?? events.length }
}

function formatPopShort(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} M hab.`
  return `${Math.round(count / 1_000)} mil hab.`
}

async function enso(): Promise<GlobeEvent[]> {
  const snapshot = await fetchEnsoLatamSnapshot()
  return snapshot.sensors.map(sensor => {
    const pop = sensor.metrics.areaPopulation
    const impact = pop !== undefined
      ? `${formatPopShort(pop)} en área monitoreada`
      : sensor.kind === "index"
        ? "Índice oceánico regional (NOAA CPC)"
        : "Sensor oceánico / costero"
    return {
      lat: sensor.lat,
      lng: sensor.lng,
      title: `${sensor.name} · ${sensor.summary}`,
      date: sensor.observedAt,
      url: "/mapa?capa=enso",
      impact,
    }
  })
}

const loaders = { usgs, nasa, gdacs, enso, local }
export async function GET(_: Request, { params }: { params: Promise<{ source: string }> }) {
  const { source } = await params
  if (!Object.hasOwn(loaders, source)) return new Response(null, { status: 404 })
  try {
    const loaded = await loaders[source as Source]()
    const items = Array.isArray(loaded) ? loaded : loaded.events
    const total = Array.isArray(loaded) ? undefined : loaded.total
    const events = items.filter(e => Number.isFinite(e.lat) && Number.isFinite(e.lng) &&
      Math.abs(e.lat) <= 90 && Math.abs(e.lng) <= 180 && Number.isFinite(Date.parse(e.date)))
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    return Response.json({ events, total: total ?? events.length, updated: new Date().toISOString() }, {
      headers: { "Cache-Control": source === "local" ? "public, max-age=30" : "public, max-age=120, s-maxage=300" },
    })
  } catch {
    return Response.json({ error: "Fuente no disponible" }, { status: 503 })
  }
}
