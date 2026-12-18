import { SaxesParser } from "saxes"
import { z } from "zod"
import { getDb } from "@/lib/db"
import { IncidentService } from "@/lib/services/incident-service"
import { getSystemConfig } from "@/lib/services/config-service"
import { recordAgentEvent } from "@/lib/services/agent-event-service"
import type { DbIncident, IncidentSeverity, IncidentType } from "@/lib/types"

export interface OfficialAlertCandidate {
  postId: string
  sourceApi: "gdacs" | "inmet_cap" | "nws_cap"
  platform: string
  authority: string
  url: string
  tipo: IncidentType
  severidad: IncidentSeverity
  ubicacion: string
  latitud: number
  longitud: number
  personasAfectadas: number
  publishedAt: string
  summary: string
  description: string
  reasoning: string
  suggestedActions: string[]
}

export interface OfficialIngestResult {
  fetched: number
  selected: number
  created: number
  updated: number
  unchanged: number
  alreadyAttended: number
  skippedCapacity: number
  sourcesSucceeded: string[]
  sourcesFailed: string[]
  createdIds: string[]
  dryRun: boolean
}

const SEVERITY_ORDER: IncidentSeverity[] = ["low", "medium", "high", "critical"]

function maxSeverity(a: string, b: IncidentSeverity): IncidentSeverity {
  const idxA = SEVERITY_ORDER.indexOf(a as IncidentSeverity)
  const idxB = SEVERITY_ORDER.indexOf(b)
  return SEVERITY_ORDER[Math.max(idxA, idxB, 0)]
}

/**
 * Calcula el centroide geográfico aproximado de un GeoJSON Point, Polygon o MultiPolygon.
 */
export function parseGeoJsonCentroid(geometry: unknown): { lat: number; lng: number } | null {
  if (!geometry || typeof geometry !== "object") return null
  const g = geometry as { type?: string; coordinates?: unknown }
  if (g.type === "Point" && Array.isArray(g.coordinates) && g.coordinates.length >= 2) {
    const lng = Number(g.coordinates[0])
    const lat = Number(g.coordinates[1])
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: Math.round(lat * 10000) / 10000, lng: Math.round(lng * 10000) / 10000 }
    }
    return null
  }

  let ring: unknown[] | null = null
  if (g.type === "Polygon" && Array.isArray(g.coordinates) && Array.isArray(g.coordinates[0])) {
    ring = g.coordinates[0] as unknown[]
  } else if (
    g.type === "MultiPolygon" &&
    Array.isArray(g.coordinates) &&
    Array.isArray(g.coordinates[0]) &&
    Array.isArray((g.coordinates[0] as unknown[])[0])
  ) {
    ring = (g.coordinates[0] as unknown[])[0] as unknown[]
  }

  if (!ring || ring.length === 0) return null
  let sumLat = 0
  let sumLng = 0
  let count = 0
  for (const pt of ring) {
    if (!Array.isArray(pt) || pt.length < 2) continue
    const lng = Number(pt[0])
    const lat = Number(pt[1])
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      sumLat += lat
      sumLng += lng
      count++
    }
  }
  if (count === 0) return null
  return {
    lat: Math.round((sumLat / count) * 10000) / 10000,
    lng: Math.round((sumLng / count) * 10000) / 10000,
  }
}

function parseGdacsPopulationCount(attrValue: string | undefined, text: string | undefined): number {
  const direct = attrValue ? Number(attrValue) : NaN
  if (Number.isFinite(direct) && direct > 0) return Math.round(direct)
  const stormMatch = text?.match(/\((\d[\d,]*)\s+in\s+Tropical\s+Storm\)/i)
  if (stormMatch) {
    const exposed = Number(stormMatch[1].replaceAll(",", ""))
    if (Number.isFinite(exposed) && exposed > 0) return Math.round(exposed)
  }
  return 0
}

const GDACS_TYPE_MAP: Record<string, { tipo: IncidentType; label: string; actions: string[] }> = {
  FL: {
    tipo: "flood",
    label: "Inundación",
    actions: ["Monitorear niveles hidrométricos y zonas ribereñas", "Evaluar rutas de evacuación y drenaje"],
  },
  TC: {
    tipo: "storm",
    label: "Ciclón tropical",
    actions: ["Activar protocolos de resguardo costero y vientos severos", "Monitorear trayectoria oficial GDACS"],
  },
  WF: {
    tipo: "fire",
    label: "Incendio forestal",
    actions: ["Vigilar perímetro de propagación y calidad del aire", "Coordinar cortafuegos y protección de viviendas"],
  },
  EQ: {
    tipo: "general",
    label: "Sismo de impacto",
    actions: ["Verificar estructuras críticas, réplicas y servicios esenciales", "Relevar reportes en zonas pobladas cercanas al epicentro"],
  },
  VO: {
    tipo: "general",
    label: "Actividad volcánica",
    actions: ["Monitorear dispersión de cenizas y radio de exclusión", "Coordinar alertas preventivas con protección civil"],
  },
  DR: {
    tipo: "general",
    label: "Sequía severa",
    actions: ["Monitorear reservas hídricas y riesgo agroalimentario", "Coordinar abastecimiento preventivo en zonas críticas"],
  },
}

/**
 * Extrae alertas globales relevantes desde XML RSS de GDACS (ONU OCHA / EC-JRC).
 * Filtra eventos de alto impacto (inundaciones, ciclones, alertas Naranja/Roja
 * vigentes o desastres con >= 1.000 personas afectadas).
 */
export function parseGdacsDisasters(xml: string): OfficialAlertCandidate[] {
  const parser = new SaxesParser()
  const byKey = new Map<string, OfficialAlertCandidate>()
  let fields: Record<string, string> | undefined
  let popAttr: string | undefined
  let tag = ""
  let hasChannel = false

  parser.on("opentag", (node) => {
    tag = node.name
    if (tag === "channel") hasChannel = true
    if (tag === "item") {
      fields = Object.create(null)
      popAttr = undefined
    }
    if (fields && tag === "gdacs:population" && typeof node.attributes.value === "string") {
      popAttr = node.attributes.value
    }
  })
  const append = (val: string) => {
    if (fields && tag) fields[tag] = (fields[tag] || "") + val
  }
  parser.on("text", append)
  parser.on("cdata", append)
  parser.on("closetag", (node) => {
    tag = ""
    if (node.name !== "item" || !fields) return
    const item = fields
    const currentPopAttr = popAttr
    fields = undefined
    popAttr = undefined

    const eventType = item["gdacs:eventtype"]?.trim()
    const eventId = item["gdacs:eventid"]?.trim()
    const mapped = eventType ? GDACS_TYPE_MAP[eventType] : undefined
    if (!mapped || !eventId || !/^\d+$/.test(eventId)) return

    const isCurrent = item["gdacs:iscurrent"]?.trim().toLowerCase()
    if (isCurrent === "false") return

    const alertLevel = (item["gdacs:alertlevel"] || "Green").trim()
    const affected = parseGdacsPopulationCount(currentPopAttr, item["gdacs:population"])

    const isHighHazard = eventType === "FL" || eventType === "TC"
    const isOrangeOrRed = alertLevel === "Red" || alertLevel === "Orange"
    const hasSignificantPop = affected >= 1000
    if (!isHighHazard && !isOrangeOrRed && !hasSignificantPop) return

    const lat = Number(item["geo:lat"])
    const lng = Number(item["geo:long"])
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return

    const rawDate = item["gdacs:datemodified"] || item.pubDate || ""
    const parsedTime = Date.parse(rawDate)
    const publishedAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString()

    let severidad: IncidentSeverity = "medium"
    if (alertLevel === "Red" || affected >= 100_000) severidad = "critical"
    else if (alertLevel === "Orange" || affected >= 10_000) severidad = "high"

    const country = (item["gdacs:country"] || "").replace(/\s+/g, " ").replace(/^,\s*|,\s*$/g, "").trim()
    const eventName = (item["gdacs:eventname"] || "").trim()
    const regionLabel = [eventName, country].filter(Boolean).join(" · ") || `${mapped.label} #${eventId}`
    const ubicacion = `${mapped.label} · ${regionLabel}`.slice(0, 195)
    const cleanDesc = (item.description || item.title || ubicacion).replace(/\s+/g, " ").trim().slice(0, 700)
    const url = `https://www.gdacs.org/report.aspx?eventtype=${eventType}&eventid=${eventId}`
    const postId = `gdacs-${eventType.toLowerCase()}-${eventId}`

    const prev = byKey.get(postId)
    if (prev && Date.parse(prev.publishedAt) >= Date.parse(publishedAt)) return

    const popNote = affected > 0 ? ` Población afectada/expuesta estimada por GDACS: ${affected.toLocaleString("es-AR")}.` : ""
    byKey.set(postId, {
      postId,
      sourceApi: "gdacs",
      platform: "GDACS (ONU OCHA / Comisión Europea)",
      authority: "GDACS · Global Disaster Alert System",
      url,
      tipo: mapped.tipo,
      severidad,
      ubicacion,
      latitud: lat,
      longitud: lng,
      personasAfectadas: affected,
      publishedAt,
      summary: `${ubicacion} — Nivel ${alertLevel} en GDACS.${popNote}`.slice(0, 220),
      description: cleanDesc,
      reasoning: `Alerta internacional verificada en GDACS (${eventType}${eventId}, nivel ${alertLevel}).`,
      suggestedActions: mapped.actions,
    })
  })

  parser.write(xml).close()
  if (!hasChannel) throw new Error("GDACS RSS inválido")
  return [...byKey.values()]
}

const InmetItemSchema = z.object({
  id: z.union([z.number(), z.string()]),
  id_aviso: z.union([z.number(), z.string()]).optional(),
  descricao: z.string().optional(),
  severidade: z.string().optional(),
  estados: z.string().optional(),
  regioes: z.string().optional(),
  data_inicio: z.string().optional(),
  poligono: z.string().nullable().optional(),
  riscos: z.array(z.string()).optional(),
  instrucoes: z.array(z.string()).optional(),
})

/**
 * Extrae avisos meteorológicos severos activos (Perigo / Grande Perigo) desde
 * el endpoint CAP JSON oficial de INMET Brasil (Sudamérica).
 */
export function parseInmetCapAlerts(payload: unknown): OfficialAlertCandidate[] {
  if (!payload || typeof payload !== "object") return []
  const hoje = (payload as { hoje?: unknown }).hoje
  if (!Array.isArray(hoje)) return []

  const results: OfficialAlertCandidate[] = []
  for (const raw of hoje) {
    const parsed = InmetItemSchema.safeParse(raw)
    if (!parsed.success) continue
    const item = parsed.data
    const sevRaw = (item.severidade || "").trim()
    if (sevRaw !== "Grande Perigo" && sevRaw !== "Perigo") continue

    let centroid: { lat: number; lng: number } | null = null
    if (item.poligono) {
      try {
        centroid = parseGeoJsonCentroid(JSON.parse(item.poligono))
      } catch {
        centroid = null
      }
    }
    if (!centroid) continue

    const desc = (item.descricao || "Alerta meteorológica").trim()
    let tipo: IncidentType = "general"
    if (/chuva|inunda|alagamento/i.test(desc)) tipo = "flood"
    else if (/tempestade|vendaval|vento|granizo|ciclone/i.test(desc)) tipo = "storm"
    else if (/inc[eê]ndio|fogo/i.test(desc)) tipo = "fire"

    const severidad: IncidentSeverity = sevRaw === "Grande Perigo" ? "critical" : "high"
    const states = (item.estados || item.regioes || "Brasil").split(",").slice(0, 3).join(", ")
    const ubicacion = `${desc} — ${states} (Brasil)`.slice(0, 195)
    const publishedAt = item.data_inicio && Number.isFinite(Date.parse(item.data_inicio))
      ? new Date(item.data_inicio).toISOString()
      : new Date().toISOString()
    const riskText = (item.riscos ?? []).join(" ").replace(/\s+/g, " ").trim()
    const actions = (item.instrucoes ?? []).map(s => s.trim()).filter(Boolean).slice(0, 3)
    const alertId = String(item.id_aviso ?? item.id)

    results.push({
      postId: `inmet-cap-${alertId}`,
      sourceApi: "inmet_cap",
      platform: "INMET Alert-AS (CAP Oficial)",
      authority: "INMET · Instituto Nacional de Meteorologia (Brasil)",
      url: "https://avisos.inmet.gov.br/",
      tipo,
      severidad,
      ubicacion,
      latitud: centroid.lat,
      longitud: centroid.lng,
      personasAfectadas: 0,
      publishedAt,
      summary: `Aviso CAP ${sevRaw}: ${desc} en ${states} (Brasil). ${riskText}`.trim().slice(0, 220),
      description: riskText || `Aviso oficial de ${desc} (${sevRaw}) emitido por INMET para ${states}.`,
      reasoning: `Alerta CAP oficial activa emitida por INMET Brasil (aviso #${alertId}, severidad ${sevRaw}).`,
      suggestedActions: actions.length ? actions : ["Seguir instrucciones de Defensa Civil (199) y Bomberos (193)"],
    })
  }
  return results
}

const NwsFeatureSchema = z.object({
  geometry: z.unknown(),
  properties: z.object({
    id: z.string(),
    event: z.string(),
    severity: z.string().optional(),
    areaDesc: z.string().optional(),
    headline: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    instruction: z.string().nullable().optional(),
    sent: z.string().optional(),
  }),
})

/**
 * Extrae alertas CAP Severe/Extreme con polígono geográfico desde NOAA NWS
 * (inundaciones repentinas, inundaciones fluviales, huracanes, tornados e incendios).
 */
export function parseNwsCapAlerts(payload: unknown): OfficialAlertCandidate[] {
  if (!payload || typeof payload !== "object") return []
  const features = (payload as { features?: unknown }).features
  if (!Array.isArray(features)) return []

  const results: OfficialAlertCandidate[] = []
  for (const raw of features) {
    const parsed = NwsFeatureSchema.safeParse(raw)
    if (!parsed.success) continue
    const { geometry, properties: p } = parsed.data
    if (!/Flood|Hurricane|Tropical Storm|Tornado|Wildfire|Red Flag|Fire Weather|Tsunami/i.test(p.event)) continue

    const centroid = parseGeoJsonCentroid(geometry)
    if (!centroid) continue

    let tipo: IncidentType = "general"
    if (/Flood/i.test(p.event)) tipo = "flood"
    else if (/Fire|Red Flag/i.test(p.event)) tipo = "fire"
    else if (/Hurricane|Tropical|Tornado|Storm/i.test(p.event)) tipo = "storm"

    const severidad: IncidentSeverity = p.severity === "Extreme" ? "critical" : "high"
    const area = (p.areaDesc || "Región bajo alerta").split(";").slice(0, 2).map(s => s.trim()).join(", ")
    const ubicacion = `${p.event} — ${area}`.slice(0, 195)
    const publishedAt = p.sent && Number.isFinite(Date.parse(p.sent))
      ? new Date(p.sent).toISOString()
      : new Date().toISOString()
    const cleanId = p.id.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-90)
    const headline = (p.headline || p.event).replace(/\s+/g, " ").trim()
    const desc = (p.description || headline).replace(/\s+/g, " ").trim().slice(0, 700)
    const instruction = p.instruction ? p.instruction.replace(/\s+/g, " ").trim().slice(0, 180) : null

    results.push({
      postId: `nws-cap-${cleanId}`,
      sourceApi: "nws_cap",
      platform: "NOAA NWS (CAP Oficial)",
      authority: "NOAA · National Weather Service",
      url: "https://alerts.weather.gov/",
      tipo,
      severidad,
      ubicacion,
      latitud: centroid.lat,
      longitud: centroid.lng,
      personasAfectadas: 0,
      publishedAt,
      summary: `${headline} (${area})`.slice(0, 220),
      description: desc,
      reasoning: `Alerta CAP oficial activa de NOAA NWS (${p.event}, severidad ${p.severity || "Severe"}).`,
      suggestedActions: instruction ? [instruction] : ["Evitar zonas anegadas y seguir avisos oficiales de emergencia"],
    })
  }
  return results
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    headers: { "User-Agent": "Zntinel/1.0 (+https://climate-crisis-dashboard.vercel.app)" },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

async function fetchJson(url: string, accept = "application/json"): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    headers: {
      "User-Agent": "Zntinel/1.0 (+https://climate-crisis-dashboard.vercel.app)",
      Accept: accept,
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function isOfficialIngestEnabled(): Promise<boolean> {
  const cfg = await getSystemConfig<{ enabled?: boolean }>("official_ingest_mode")
  // Habilitado por defecto salvo pausa explícita en config_sistema
  return cfg?.enabled !== false
}

export async function runOfficialIngest(
  { dryRun = false, maxPerRun = 20 }: { dryRun?: boolean; maxPerRun?: number } = {},
): Promise<OfficialIngestResult> {
  const [gdacs7d, gdacsOngoing, inmet, nws] = await Promise.allSettled([
    fetchText("https://www.gdacs.org/xml/rss_7d.xml").then(parseGdacsDisasters),
    fetchText("https://www.gdacs.org/xml/rss.xml").then(parseGdacsDisasters),
    fetchJson("https://apiprevmet3.inmet.gov.br/avisos/ativos").then(parseInmetCapAlerts),
    fetchJson("https://api.weather.gov/alerts/active?status=actual&message_type=alert&severity=Extreme,Severe", "application/geo+json").then(parseNwsCapAlerts),
  ])

  const sourcesSucceeded: string[] = []
  const sourcesFailed: string[] = []
  const mergedMap = new Map<string, OfficialAlertCandidate>()

  if (gdacs7d.status === "fulfilled" || gdacsOngoing.status === "fulfilled") {
    sourcesSucceeded.push("GDACS")
    for (const item of [
      ...(gdacsOngoing.status === "fulfilled" ? gdacsOngoing.value : []),
      ...(gdacs7d.status === "fulfilled" ? gdacs7d.value : []),
    ]) {
      mergedMap.set(item.postId, item)
    }
  } else {
    sourcesFailed.push("GDACS")
  }

  if (inmet.status === "fulfilled") {
    sourcesSucceeded.push("INMET CAP")
    for (const item of inmet.value.slice(0, 8)) mergedMap.set(item.postId, item)
  } else {
    sourcesFailed.push("INMET CAP")
  }

  if (nws.status === "fulfilled") {
    sourcesSucceeded.push("NOAA NWS CAP")
    for (const item of nws.value.slice(0, 6)) mergedMap.set(item.postId, item)
  } else {
    sourcesFailed.push("NOAA NWS CAP")
  }

  if (sourcesSucceeded.length === 0) {
    throw new Error("Ninguna fuente oficial externa respondió correctamente")
  }

  const allCandidates = [...mergedMap.values()].sort((a, b) => {
    const sevDiff = SEVERITY_ORDER.indexOf(b.severidad) - SEVERITY_ORDER.indexOf(a.severidad)
    if (sevDiff !== 0) return sevDiff
    if (b.personasAfectadas !== a.personasAfectadas) return b.personasAfectadas - a.personasAfectadas
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  })

  const selected = allCandidates.slice(0, maxPerRun)

  if (dryRun) {
    return {
      fetched: allCandidates.length,
      selected: selected.length,
      created: 0,
      updated: 0,
      unchanged: 0,
      alreadyAttended: 0,
      skippedCapacity: 0,
      sourcesSucceeded,
      sourcesFailed,
      createdIds: [],
      dryRun: true,
    }
  }

  const db = await getDb()
  let created = 0
  let updated = 0
  let unchanged = 0
  let alreadyAttended = 0
  let skippedCapacity = 0
  const createdIds: string[] = []
  const createdIncidents: DbIncident[] = []

  for (const item of selected) {
    const existing = await db.findIncidentByPostId(item.postId)
    if (existing) {
      if (existing.estado === "atendido") {
        alreadyAttended++
        continue
      }
      const nextSeverity = maxSeverity(existing.severidad, item.severidad)
      const nextAffected = Math.max(existing.personas_afectadas ?? 0, item.personasAfectadas)
      if (nextSeverity !== existing.severidad || nextAffected !== (existing.personas_afectadas ?? 0)) {
        await db.updateIncident(existing.id, {
          severidad: nextSeverity,
          personas_afectadas: nextAffected,
          updated_at: new Date().toISOString(),
        })
        updated++
      } else {
        unchanged++
      }
      continue
    }

    if (!(await IncidentService.canCreateMore())) {
      skippedCapacity++
      continue
    }

    const nowIso = new Date().toISOString()
    const inserted = await db.insertIncident({
      tipo: item.tipo,
      severidad: item.severidad,
      ubicacion: item.ubicacion,
      latitud: item.latitud,
      longitud: item.longitud,
      personas_afectadas: item.personasAfectadas,
      fuente: "social",
      estado: "activo",
      fuente_detalles: {
        validated: true,
        official_feed: true,
        source_api: item.sourceApi,
        validated_source: item.platform,
        platform: item.platform,
        platform_id: "press",
        username: item.authority,
        author_url: item.url,
        content: item.description,
        post_id: item.postId,
        posted_at: item.publishedAt,
        hashtag: "#AlertaOficial",
        hashtags: ["#AlertaOficial", `#${item.sourceApi.toUpperCase()}`],
        reports_count: 1,
        related_post_ids: [item.postId],
        corroborations: [],
        ai_analysis: {
          summary: item.summary,
          reasoning: item.reasoning,
          suggestedActions: item.suggestedActions,
          relatedPostIds: [item.postId],
        },
      },
      created_at: item.publishedAt,
      updated_at: nowIso,
    })
    created++
    createdIds.push(inserted.id)
    createdIncidents.push(inserted)
  }

  if (createdIncidents.length > 0) {
    try {
      const { dispatchAlertNotificationsForIncidents } = await import("@/lib/services/alert-subscription-service")
      await dispatchAlertNotificationsForIncidents(createdIncidents)
    } catch {
      // Fallos de envío saliente no abortan la ingesta oficial.
    }
  }

  await recordAgentEvent(
    created > 0 ? "alert" : "complete",
    `Sincronización oficial (${sourcesSucceeded.join(", ")}): ${selected.length} alertas evaluadas, ${created} nuevas, ${updated} actualizadas y ${unchanged} sin cambios.`,
    "Ingesta oficial",
  )

  return {
    fetched: allCandidates.length,
    selected: selected.length,
    created,
    updated,
    unchanged,
    alreadyAttended,
    skippedCapacity,
    sourcesSucceeded,
    sourcesFailed,
    createdIds,
    dryRun: false,
  }
}
