import { PUBLIC_APP_URL, type PublicShareIncident } from "./public-incident"

const EARTH_RADIUS_KM = 6371

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
}

export const SEVERITY_RANK: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
}

export function meetsMinimumSeverity(incidentSeverity: string, minSeverity: string): boolean {
  return (SEVERITY_RANK[incidentSeverity] ?? 1) >= (SEVERITY_RANK[minSeverity] ?? 1)
}

export interface RegionalZone {
  slug: string
  name: string
  shortName: string
  subtitle: string
  lat: number
  lng: number
  /** null significa cobertura global sin filtro radial */
  radiusKm: number | null
  mapZoom: number
}

export const REGIONAL_ZONES: RegionalZone[] = [
  {
    slug: "global",
    name: "Panorama Global",
    shortName: "Global",
    subtitle: "Todas las alertas ciudadanas y fuentes oficiales verificadas activas en el mundo",
    lat: 10,
    lng: -35,
    radiusKm: null,
    mapZoom: 2,
  },
  {
    slug: "cono-sur-cuenca-plata",
    name: "Cuenca del Plata y Norte Argentino",
    shortName: "Argentina · Cuenca del Plata",
    subtitle: "NOA, NEA, Litoral, Paraguay y cuencas de los ríos Paraná, Paraguay, Pilcomayo y Salí-Dulce",
    lat: -26.8,
    lng: -61.5,
    radiusKm: 1150,
    mapZoom: 5,
  },
  {
    slug: "pacifico-ecuador-guayas",
    name: "Ecuador y Cuenca del Guayas",
    shortName: "Ecuador · Guayas",
    subtitle: "Costa ecuatoriana, cuenca del río Guayas, Esmeraldas, Manabí y corredor Niño 1+2",
    lat: -1.8,
    lng: -79.5,
    radiusKm: 580,
    mapZoom: 6,
  },
  {
    slug: "costa-norte-peru",
    name: "Perú · Costa Norte y Vertiente Andina",
    shortName: "Perú · Costa Norte",
    subtitle: "Piura, Tumbes, Lambayeque, La Libertad, Lima y cuencas andinas",
    lat: -8.5,
    lng: -78.0,
    radiusKm: 900,
    mapZoom: 5,
  },
  {
    slug: "brasil-atlantico-sur",
    name: "Brasil · Sur, Sudeste y Cuencas Tropicales",
    shortName: "Brasil",
    subtitle: "Río Grande do Sul, Santa Catarina, Paraná, Sudeste y avisos CAP de INMET",
    lat: -18.5,
    lng: -49.0,
    radiusKm: 1850,
    mapZoom: 4,
  },
  {
    slug: "andes-caribe-centroamerica",
    name: "Colombia, Caribe y Centroamérica",
    shortName: "Colombia · Centroamérica",
    subtitle: "Cuenca del Magdalena, Pacífico colombiano, Panamá, Corredor Seco e islas del Caribe",
    lat: 9.0,
    lng: -76.5,
    radiusKm: 1450,
    mapZoom: 5,
  },
  {
    slug: "norteamerica",
    name: "Norteamérica y Golfo de México",
    shortName: "Norteamérica",
    subtitle: "México, costa del Golfo y alertas meteorológicas severas NOAA NWS CAP",
    lat: 31.5,
    lng: -97.0,
    radiusKm: 2400,
    mapZoom: 4,
  },
]

export function getRegionBySlug(slug?: string | null): RegionalZone {
  if (!slug) return REGIONAL_ZONES[0]
  return REGIONAL_ZONES.find((r) => r.slug === slug) ?? REGIONAL_ZONES[0]
}

export function matchesRegion(lat: number, lng: number, region: RegionalZone): boolean {
  if (region.radiusKm === null) return true
  return haversineKm(region.lat, region.lng, lat, lng) <= region.radiusKm
}

/**
 * Detecta direcciones IPv4 o IPv6 privadas, loopback, link-local, metadata cloud o reservadas.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, "")
  const v4Mapped = clean.startsWith("::ffff:") ? clean.slice(7) : clean

  const ipv4Match = v4Mapped.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])]
    if (a > 255 || b > 255 || Number(ipv4Match[3]) > 255 || Number(ipv4Match[4]) > 255) return true
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    if (a >= 224) return true
    return false
  }

  if (clean.includes(":")) {
    if (clean === "::" || clean === "::1") return true
    if (clean.startsWith("fe8") || clean.startsWith("fe9") || clean.startsWith("fea") || clean.startsWith("feb")) return true
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true
    if (clean.startsWith("ff")) return true
    return false
  }

  return false
}

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".arpa", ".test"]

/**
 * Validación sincrónica estricta de formato para URLs de webhook saliente (anti-SSRF).
 * Solo acepta HTTPS con nombre de dominio público (sin credenciales embebidas ni IPs locales).
 */
export function isSafeWebhookUrlFormat(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 500) return false
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }
  if (parsed.protocol !== "https:") return false
  if (parsed.username || parsed.password) return false
  if (parsed.port && parsed.port !== "443") return false

  const host = parsed.hostname.toLowerCase()
  if (!host || host === "localhost" || !host.includes(".")) return false
  if (host.startsWith("[") || host.endsWith("]")) return false
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && isPrivateOrReservedIp(host)) return false
  return true
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
}

export function buildRssFeedXml(opts: {
  title: string
  description: string
  feedUrl: string
  siteUrl?: string
  items: PublicShareIncident[]
}): string {
  const siteUrl = (opts.siteUrl || PUBLIC_APP_URL).replace(/\/+$/, "")
  const nowUtc = new Date().toUTCString()

  const itemsXml = opts.items
    .map((item) => {
      const link = `${siteUrl}/seguimiento/${encodeURIComponent(item.id)}`
      const affected =
        item.personasAfectadas > 0
          ? ` · ${item.personasAfectadas.toLocaleString("es-AR")} personas afectadas`
          : ""
      const itemTitle = `${item.tipoLabel} (${item.severidadLabel}) — ${item.ubicacion}${affected}`
      const descParts = [
        `${item.fuenteLabel}. Gravedad: ${item.severidadLabel}.`,
        item.personasAfectadas > 0
          ? `Personas afectadas reportadas: ${item.personasAfectadas.toLocaleString("es-AR")}.`
          : null,
        item.resumen || null,
        `Mapa en vivo: ${siteUrl}/mapa?incidente=${encodeURIComponent(item.id)}`,
      ].filter(Boolean)
      const pubDate = Number.isFinite(Date.parse(item.createdAt))
        ? new Date(item.createdAt).toUTCString()
        : nowUtc

      return `    <item>
      <title>${escapeXml(itemTitle)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(item.tipoLabel)}</category>
      <description>${escapeXml(descParts.join(" "))}</description>
      <georss:point>${item.latitud} ${item.longitud}</georss:point>
    </item>`
    })
    .join("\n")

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:georss="http://www.georss.org/georss">
  <channel>
    <title>${escapeXml(opts.title)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(opts.description)}</description>
    <language>es</language>
    <lastBuildDate>${escapeXml(nowUtc)}</lastBuildDate>
    <atom:link href="${escapeXml(opts.feedUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`
}
