import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowUpRight,
  Globe2,
  Map,
  MapPin,
  Radio,
  Rss,
  Users,
  Waves,
} from "lucide-react"
import { ShareAlertBar } from "@/components/shared/share-alert-bar"
import { SituacionSubscribeTrigger } from "@/components/situacion/situacion-subscribe-trigger"
import { getDb, hasDatabaseConfig } from "@/lib/db"
import { fetchEnsoLatamSnapshot, type EnsoSnapshot } from "@/lib/enso-latam"
import { PUBLIC_APP_URL, toPublicShareIncident, type PublicShareIncident } from "@/lib/public-incident"
import { REGIONAL_ZONES, getRegionBySlug, matchesRegion } from "@/lib/regions"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ region?: string }>
}): Promise<Metadata> {
  const { region: slug } = await searchParams
  const region = getRegionBySlug(slug)
  const title = `Situación en vivo: ${region.name}`
  const description = `${region.subtitle}. Monitoreo abierto de inundaciones, incendios, tormentas, personas afectadas y sensores El Niño en Zntinel.`
  const url =
    region.slug === "global"
      ? `${PUBLIC_APP_URL}/situacion`
      : `${PUBLIC_APP_URL}/situacion?region=${encodeURIComponent(region.slug)}`

  return {
    title,
    description,
    openGraph: {
      title: `${title} · Zntinel`,
      description,
      url,
      siteName: "Zntinel",
      locale: "es_AR",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · Zntinel`,
      description,
    },
  }
}

const SEVERITY_BADGE: Record<string, string> = {
  critical: "border-rose-500/45 bg-rose-500/15 text-rose-200",
  high: "border-orange-500/45 bg-orange-500/15 text-orange-200",
  medium: "border-yellow-500/40 bg-yellow-500/15 text-yellow-200",
  low: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
}

export default async function SituacionPage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string }>
}) {
  const { region: slug } = await searchParams
  const activeRegion = getRegionBySlug(slug)

  let incidents: PublicShareIncident[] = []
  let dbUnavailable = false

  const [dbResult, ensoResult] = await Promise.allSettled([
    hasDatabaseConfig()
      ? getDb().then((db) =>
          db.listIncidents({
            estado: "activo",
            onlyReports: true,
            sortBy: "severity",
            limit: 400,
          }),
        )
      : Promise.reject(new Error("no_db")),
    Promise.race([
      fetchEnsoLatamSnapshot(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]),
  ])

  if (dbResult.status === "fulfilled") {
    incidents = dbResult.value
      .map((row) => toPublicShareIncident(row))
      .filter((item): item is PublicShareIncident => {
        if (!item) return false
        return matchesRegion(item.latitud, item.longitud, activeRegion)
      })
  } else {
    dbUnavailable = true
  }

  const ensoSnapshot: EnsoSnapshot | null = ensoResult.status === "fulfilled" ? ensoResult.value : null
  const regionalSensors = (ensoSnapshot?.sensors ?? []).filter((s) =>
    matchesRegion(s.lat, s.lng, activeRegion),
  )
  const nino12 = ensoSnapshot?.indices.find((i) => i.id === "nino12")
  const nino34 = ensoSnapshot?.indices.find((i) => i.id === "nino34")

  const totalAffected = incidents.reduce((sum, i) => sum + i.personasAfectadas, 0)
  const criticalOrHigh = incidents.filter(
    (i) => i.severidad === "critical" || i.severidad === "high",
  ).length

  const mapHref =
    activeRegion.radiusKm === null
      ? "/mapa"
      : `/mapa?lat=${activeRegion.lat}&lng=${activeRegion.lng}&zoom=${activeRegion.mapZoom}`

  const rssHref = `/api/public/feed?region=${encodeURIComponent(activeRegion.slug)}&format=rss`
  const jsonHref = `/api/public/feed?region=${encodeURIComponent(activeRegion.slug)}&format=json`

  const sharePath =
    activeRegion.slug === "global"
      ? "/situacion"
      : `/situacion?region=${encodeURIComponent(activeRegion.slug)}`
  const shareText = `Boletín en vivo Zntinel — ${activeRegion.name}: ${incidents.length} alertas activas${
    totalAffected > 0 ? ` y ${totalAffected.toLocaleString("es-AR")} personas afectadas registradas` : ""
  }.`

  return (
    <div className="min-h-dvh bg-[#080b0d] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-[#0b0e11]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" aria-label="Inicio de Zntinel" className="shrink-0">
              <Image
                src="/zntinel-logo-trimmed.png"
                alt="Zntinel"
                width={382}
                height={141}
                className="h-8 w-auto object-contain sm:h-10"
                priority
              />
            </Link>
            <span className="hidden h-5 w-px bg-zinc-800 sm:block" />
            <span className="truncate text-xs font-semibold uppercase tracking-wider text-sky-300 sm:text-sm">
              Situación Regional en Vivo
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={mapHref}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-500 hover:text-white sm:px-4 sm:text-sm"
            >
              <Map className="size-4 text-sky-400" />
              <span>Mapa en vivo</span>
            </Link>
            <Link
              href="/reportar"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 sm:px-4 sm:text-sm"
            >
              <span>Reportar</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Selector de regiones y cuencas */}
        <nav aria-label="Regiones y cuencas monitoreadas" className="flex flex-wrap gap-2">
          {REGIONAL_ZONES.map((zone) => {
            const active = zone.slug === activeRegion.slug
            const href = zone.slug === "global" ? "/situacion" : `/situacion?region=${zone.slug}`
            return (
              <Link
                key={zone.slug}
                href={href}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? "border-rose-500/60 bg-rose-500/15 text-rose-200"
                    : "border-zinc-800 bg-[#10151c] text-zinc-300 hover:border-zinc-600 hover:text-white"
                }`}
              >
                <Globe2 className="size-3.5 shrink-0 opacity-80" />
                <span>{zone.shortName}</span>
              </Link>
            )
          })}
        </nav>

        {/* Encabezado ejecutivo regional */}
        <section className="rounded-2xl border border-zinc-800 bg-gradient-to-br from-[#10161e] to-[#0b0f14] p-5 sm:p-7">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
            <div className="space-y-2 max-w-2xl">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-rose-400">
                <Radio className="size-3.5" /> Boletín público para ciudadanía, prensa y defensa civil
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                {activeRegion.name}
              </h1>
              <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">{activeRegion.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <SituacionSubscribeTrigger
                zone={{
                  name: activeRegion.shortName,
                  lat: activeRegion.lat,
                  lng: activeRegion.lng,
                  radiusKm: Math.min(1000, activeRegion.radiusKm ?? 250),
                }}
              />
              <a
                href={rssHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 sm:text-sm"
              >
                <Rss className="size-4" />
                <span>RSS 2.0</span>
              </a>
              <a
                href={jsonHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20 sm:text-sm"
              >
                <span>JSON Feed</span>
              </a>
            </div>
          </div>

          {/* Métricas ejecutivas */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
              <span className="text-xs font-medium text-zinc-400">Alertas activas en región</span>
              <p className="mt-1 text-3xl font-bold tabular-nums text-white">
                {dbUnavailable ? "—" : incidents.length}
              </p>
              <span className="mt-1 block text-xs text-emerald-300">Reportes y fuentes oficiales</span>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
              <span className="text-xs font-medium text-zinc-400">Severidad alta o crítica</span>
              <p className="mt-1 text-3xl font-bold tabular-nums text-orange-300">
                {dbUnavailable ? "—" : criticalOrHigh}
              </p>
              <span className="mt-1 block text-xs text-zinc-400">Prioridad de monitoreo</span>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
              <span className="text-xs font-medium text-zinc-400">Personas afectadas registradas</span>
              <p className="mt-1 text-3xl font-bold tabular-nums text-rose-300">
                {dbUnavailable ? "—" : totalAffected.toLocaleString("es-AR")}
              </p>
              <span className="mt-1 block text-xs text-zinc-400">Suma de reportes con cifra verificada</span>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
              <span className="text-xs font-medium text-zinc-400">Anomalía El Niño (NOAA CPC)</span>
              <p className="mt-1 text-2xl font-bold font-mono text-amber-300">
                {nino12
                  ? `${nino12.anomalyC >= 0 ? "+" : ""}${nino12.anomalyC.toFixed(1).replace(".", ",")} °C`
                  : "En consulta"}
              </p>
              <span className="mt-1 block text-xs text-zinc-400">
                {nino12
                  ? `Niño 1+2${nino34 ? ` · Niño 3.4: ${nino34.anomalyC >= 0 ? "+" : ""}${nino34.anomalyC.toFixed(1).replace(".", ",")} °C` : ""}`
                  : "Telemetría Pacífico y cuencas"}
              </span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4">
            <span className="text-xs text-zinc-400">
              Compartir este panorama regional en tiempo real:
            </span>
            <ShareAlertBar urlPath={sharePath} shareText={shareText} compact />
          </div>
        </section>

        {/* Telemetría hidrometeorológica regional si hay estaciones en la cuenca */}
        {regionalSensors.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                <Waves className="size-5 text-amber-400" />
                Sensores oceánicos e hidrológicos en esta región ({regionalSensors.length})
              </h2>
              <Link
                href="/mapa?capa=enso"
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:underline"
              >
                Ver capa El Niño completa <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {regionalSensors.slice(0, 6).map((sensor) => (
                <div
                  key={sensor.id}
                  className="rounded-xl border border-zinc-800 bg-[#10151c] p-4 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-300">{sensor.country}</span>
                    <span className="font-mono text-[11px] text-zinc-400">{sensor.source}</span>
                  </div>
                  <p className="text-sm font-bold text-white">{sensor.name}</p>
                  <p className="text-zinc-300">{sensor.summary}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Listado de incidentes activos en la región */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Focos de emergencia activos ({incidents.length})
            </h2>
            <Link
              href={mapHref}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300 hover:underline sm:text-sm"
            >
              Explorar todos en el mapa interactivo <ArrowUpRight className="size-4" />
            </Link>
          </div>

          {dbUnavailable ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
              No pudimos consultar la base de datos en este instante. Intentá recargar en unos segundos.
            </div>
          ) : incidents.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-[#10151c] p-8 text-center space-y-3">
              <p className="text-base font-semibold text-zinc-200">
                No hay alertas activas registradas dentro de este corredor en este momento.
              </p>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Podés activar una alerta automática para recibir aviso inmediato apenas ingrese un reporte ciudadano o una alerta oficial en {activeRegion.shortName}.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {incidents.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-800 bg-[#10151c] p-4 sm:p-5"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                          SEVERITY_BADGE[item.severidad] ?? SEVERITY_BADGE.medium
                        }`}
                      >
                        {item.severidadLabel}
                      </span>
                      <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300">
                        {item.fuenteLabel}
                      </span>
                      {item.pendienteValidacion && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-yellow-300">
                          <AlertTriangle className="size-3" /> En verificación
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold leading-snug text-white">
                      {item.tipoLabel} · {item.ubicacion}
                    </h3>

                    {item.resumen && (
                      <p className="text-xs leading-relaxed text-zinc-300 line-clamp-3">{item.resumen}</p>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-zinc-800/80 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                      {item.personasAfectadas > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-200">
                          <Users className="size-3" />
                          {item.personasAfectadas.toLocaleString("es-AR")} personas afectadas
                        </span>
                      ) : (
                        <span>Zona {item.latitud.toFixed(2)}°, {item.longitud.toFixed(2)}°</span>
                      )}
                      <time dateTime={item.createdAt}>
                        {new Date(item.createdAt).toLocaleDateString("es-AR", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/mapa?incidente=${encodeURIComponent(item.id)}`}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:border-sky-400/60 hover:text-white"
                      >
                        <MapPin className="size-3.5 text-sky-400" />
                        Ver en mapa
                      </Link>
                      <Link
                        href={`/seguimiento/${encodeURIComponent(item.id)}`}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
                      >
                        Seguimiento <ArrowUpRight className="size-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
