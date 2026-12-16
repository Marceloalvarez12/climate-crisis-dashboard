import { SaxesParser } from "saxes"
import { z } from "zod"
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
  properties: z.object({ place: z.string().nullable(), mag: z.number(), time: z.number(), type: z.string() }),
})
async function usgs(): Promise<GlobeEvent[]> {
  const res = await download("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson")
  const { features } = z.object({ features: z.array(quake) }).parse(await res.json())
  return features.filter(e => e.properties.type === "earthquake" && e.properties.mag >= 4.5)
    .map(({ id, geometry: { coordinates: [lng, lat] }, properties: p }) => ({
      lat, lng, title: `Sismo M${p.mag.toFixed(1)} · ${p.place || "Zona sin nombre"}`,
      date: new Date(p.time).toISOString(),
      url: "https://earthquake.usgs.gov/earthquakes/eventpage/" + encodeURIComponent(id),
    }))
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
      date: latest.date, url: "https://eonet.gsfc.nasa.gov/api/v3/events/" + encodeURIComponent(event.id) }]
  })
}

async function gdacs(): Promise<GlobeEvent[]> {
  const xml = await (await download("https://www.gdacs.org/xml/rss_7d.xml")).text()
  const parser = new SaxesParser()
  const alerts = new Map<string, GlobeEvent>()
  let fields: Record<string, string> | undefined
  let tag = ""
  let channel = false
  parser.on("opentag", node => {
    tag = node.name
    if (tag === "channel") channel = true
    if (tag === "item") fields = Object.create(null)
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
    fields = undefined
    const type = item["gdacs:eventtype"], id = item["gdacs:eventid"]
    if (!["FL", "TC"].includes(type) || !/^\d+$/.test(id)) return
    const date = item["gdacs:datemodified"] || item.pubDate
    const key = type + id
    if (!Number.isFinite(Date.parse(date)) || Date.parse(alerts.get(key)?.date || "") >= Date.parse(date)) return
    const name = item["gdacs:eventname"] || item["gdacs:country"] || id
    alerts.set(key, {
      lat: parseFloat(item["geo:lat"]), lng: parseFloat(item["geo:long"]),
      title: (type === "TC" ? "Ciclón · " : "Inundación · ") + name,
      date: new Date(date).toISOString(),
      url: `https://www.gdacs.org/report.aspx?eventtype=${type}&eventid=${id}`,
    })
  })
  parser.write(xml).close()
  if (!channel) throw new Error("Invalid RSS")
  return [...alerts.values()]
}

async function local(): Promise<GlobeEvent[]> {
  const labels: Record<string, string> = { fire: "Incendio", flood: "Inundación", storm: "Tormenta",
    accident: "Accidente", violence: "Violencia", looting: "Saqueo", general: "Otro incidente" }
  const { rows } = await getPool().query<{
    latitud: number
    longitud: number
    tipo: string
    ubicacion: string
    personas_afectadas: number
    fuente: string
    fuente_detalles: Record<string, unknown> | null
    created_at: Date
  }>(`
    SELECT latitud, longitud, tipo, ubicacion, personas_afectadas, fuente, fuente_detalles, created_at
    FROM incidentes
    WHERE estado = 'activo'
      AND NOT (fuente_detalles @> '{"simulated":true}' OR fuente_detalles @> '{"simulation_engine":true}')
      AND NOT (fuente = 'sensor' AND COALESCE(fuente_detalles->>'source_api', '') IN ('usgs', 'eonet'))
    ORDER BY created_at DESC LIMIT 50`)
  return rows.map(row => {
    const isCitizen = row.fuente === "citizen"
    const pending = row.fuente === "social" && row.fuente_detalles?.validated !== true
    const place = isCitizen ? "Zona aproximada" : `${row.ubicacion}${pending ? " (en verificación)" : ""}`
    const impact = row.personas_afectadas > 0 ? ` · ${row.personas_afectadas.toLocaleString("es-AR")} afectados` : ""
    return {
      lat: isCitizen ? Math.round(row.latitud * 100) / 100 : row.latitud,
      lng: isCitizen ? Math.round(row.longitud * 100) / 100 : row.longitud,
      title: `${labels[row.tipo] || "Incidente"} · ${place}${impact}`,
      date: row.created_at.toISOString(),
      url: "/mapa",
    }
  })
}

async function enso(): Promise<GlobeEvent[]> {
  const snapshot = await fetchEnsoLatamSnapshot()
  return snapshot.sensors.map(sensor => ({
    lat: sensor.lat,
    lng: sensor.lng,
    title: `${sensor.name} · ${sensor.summary}`,
    date: sensor.observedAt,
    url: "/mapa?capa=enso",
  }))
}

const loaders = { usgs, nasa, gdacs, enso, local }
export async function GET(_: Request, { params }: { params: Promise<{ source: string }> }) {
  const { source } = await params
  if (!Object.hasOwn(loaders, source)) return new Response(null, { status: 404 })
  try {
    const items = await loaders[source as Source]()
    const events = items.filter(e => Number.isFinite(e.lat) && Number.isFinite(e.lng) &&
      Math.abs(e.lat) <= 90 && Math.abs(e.lng) <= 180 && Number.isFinite(Date.parse(e.date)))
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    return Response.json({ events, updated: new Date().toISOString() }, {
      headers: { "Cache-Control": source === "local" ? "public, max-age=30" : "public, max-age=120, s-maxage=300" },
    })
  } catch {
    return Response.json({ error: "Fuente no disponible" }, { status: 503 })
  }
}
