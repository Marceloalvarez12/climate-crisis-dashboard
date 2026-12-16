import { isNonReportIncident, type DbIncident, type IncidentType } from "./types"

export const PUBLIC_APP_URL = (process.env.APP_URL || "https://climate-crisis-dashboard.vercel.app").replace(/\/+$/, "")

export const INCIDENT_TYPE_LABELS: Record<string, string> = {
  flood: "Inundación",
  fire: "Incendio",
  storm: "Tormenta",
  accident: "Accidente",
  looting: "Saqueo",
  violence: "Violencia",
  general: "Emergencia",
}

export const INCIDENT_SEVERITY_LABELS: Record<string, string> = {
  critical: "Crítica",
  high: "Alta",
  medium: "Media",
  low: "Baja",
}

export const INCIDENT_SOURCE_BADGES: Record<string, string> = {
  citizen: "Reporte ciudadano",
  social: "Alerta verificada",
  sensor: "Fuente oficial",
  camera: "Cámara operativa",
}

export interface PublicShareIncident {
  id: string
  tipo: string
  tipoLabel: string
  severidad: string
  severidadLabel: string
  ubicacion: string
  latitud: number
  longitud: number
  personasAfectadas: number
  fuente: string
  fuenteLabel: string
  pendienteValidacion: boolean
  estado: "activo" | "atendido"
  resumen?: string
  createdAt: string
}

/**
 * Sanitiza un incidente de base de datos para exposición pública (OpenGraph,
 * seguimiento y tarjetas compartibles). Nunca expone domicilio/coordenadas
 * exactas de reportes ciudadanos, contacto ni pruebas ZK completas.
 */
export function toPublicShareIncident(incident: DbIncident): PublicShareIncident | null {
  if (!incident || isNonReportIncident(incident)) return null
  const isCitizen = incident.fuente === "citizen"
  const pendingValidation = incident.fuente === "social" && incident.fuente_detalles?.validated !== true
  const analysis = incident.fuente_detalles?.ai_analysis as Record<string, unknown> | undefined
  const rawSummary = !isCitizen && typeof analysis?.summary === "string" ? analysis.summary.trim() : ""

  let fuenteLabel = INCIDENT_SOURCE_BADGES[incident.fuente] ?? "Alerta registrada"
  if (incident.fuente === "social") {
    if (incident.fuente_detalles?.official_feed === true) fuenteLabel = "Fuente oficial verificada"
    else if (pendingValidation) fuenteLabel = "Reporte en verificación"
  }

  return {
    id: incident.id,
    tipo: incident.tipo,
    tipoLabel: INCIDENT_TYPE_LABELS[incident.tipo] ?? "Emergencia",
    severidad: incident.severidad,
    severidadLabel: INCIDENT_SEVERITY_LABELS[incident.severidad] ?? incident.severidad,
    ubicacion: isCitizen ? "Reporte ciudadano · zona aproximada" : incident.ubicacion,
    latitud: isCitizen ? Math.round(incident.latitud * 100) / 100 : Math.round(incident.latitud * 10000) / 10000,
    longitud: isCitizen ? Math.round(incident.longitud * 100) / 100 : Math.round(incident.longitud * 10000) / 10000,
    personasAfectadas: Math.max(0, Number(incident.personas_afectadas) || 0),
    fuente: incident.fuente,
    fuenteLabel,
    pendienteValidacion: pendingValidation,
    estado: incident.estado === "atendido" ? "atendido" : "activo",
    resumen: rawSummary ? rawSummary.slice(0, 180) : undefined,
    createdAt: incident.created_at,
  }
}

export function buildIncidentShareText(input: {
  tipo: string
  severidad: string
  ubicacion: string
  personasAfectadas?: number
}): string {
  const tipoLabel = INCIDENT_TYPE_LABELS[input.tipo] ?? "Emergencia"
  const sevLabel = INCIDENT_SEVERITY_LABELS[input.severidad] ?? input.severidad
  const affected =
    input.personasAfectadas && input.personasAfectadas > 0
      ? ` · ${input.personasAfectadas.toLocaleString("es-AR")} personas afectadas`
      : ""
  return `Alerta en Zntinel: ${tipoLabel} (${sevLabel}) — ${input.ubicacion}${affected}. Seguimiento y mapa en vivo:`
}

export function buildWhatsAppShareUrl(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`.trim())}`
}

export function buildXShareUrl(text: string, url: string): string {
  const params = new URLSearchParams({ text, url })
  return `https://x.com/intent/tweet?${params.toString()}`
}

export interface EmbedMapOptions {
  baseUrl?: string
  enso?: boolean
  tipo?: IncidentType | "all"
  window?: "all" | "24h" | "7d" | "30d"
  lat?: number
  lng?: number
  zoom?: number
}

export function buildEmbedMapUrl(opts: EmbedMapOptions = {}): string {
  const base = (opts.baseUrl || PUBLIC_APP_URL).replace(/\/+$/, "")
  const params = new URLSearchParams({ embed: "1" })
  if (opts.enso) params.set("capa", "enso")
  if (opts.tipo && opts.tipo !== "all") params.set("tipo", opts.tipo)
  if (opts.window && opts.window !== "all") params.set("window", opts.window)
  if (typeof opts.lat === "number" && typeof opts.lng === "number" && Number.isFinite(opts.lat) && Number.isFinite(opts.lng)) {
    params.set("lat", opts.lat.toFixed(4))
    params.set("lng", opts.lng.toFixed(4))
    if (typeof opts.zoom === "number" && Number.isFinite(opts.zoom)) {
      params.set("zoom", String(Math.round(opts.zoom)))
    }
  }
  return `${base}/mapa?${params.toString()}`
}

export function buildMapEmbedSnippet(opts: EmbedMapOptions = {}): string {
  const src = buildEmbedMapUrl(opts)
  return `<iframe src="${src}" width="100%" height="560" style="border:0;border-radius:12px;overflow:hidden" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Zntinel — Mapa de emergencias en vivo"></iframe>`
}
