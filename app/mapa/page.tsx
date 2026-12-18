"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import Image from "next/image"
import useSWR from "swr"
import useSWRInfinite from "swr/infinite"
import { LocateFixed, MapPinPlus, Loader2, AlertTriangle, MapPin, ArrowUpRight, Search, X, Waves, Globe2, Compass, Users, ChevronDown, Share2, Code2, Check, Copy, BellRing } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ShareAlertBar } from "@/components/shared/share-alert-bar"
import { ZoneAlertModal } from "@/components/mapa/zone-alert-modal"
import { PUBLIC_APP_URL, buildIncidentShareText, buildMapEmbedSnippet } from "@/lib/public-incident"
import type { Incident } from "@/lib/types"
import type { IncidentSortBy } from "@/lib/db"
import type { EnsoLevel, EnsoSensorKind, EnsoSnapshot } from "@/lib/enso-latam"
import type { MapViewportTarget } from "@/components/reportar/location-picker-map"

import { useLocation } from "@/components/reportar/use-location"

const PAGE_SIZE = 100

type TimeWindow = "all" | "24h" | "7d" | "30d"

interface PublicIncidentsResponse {
  updatedAt: string
  incidents: PublicIncident[]
  total?: number
  limit?: number
  offset?: number
  hasMore?: boolean
  nextOffset?: number | null
}

const MapInner = dynamic(
  () => import("@/components/reportar/location-picker-map").then((m) => m.LocationPickerMap),
  { ssr: false },
)

interface PublicIncident {
  id:                 string
  tipo:               Incident["type"]
  severidad:          Incident["severity"]
  ubicacion:          string
  latitud:            number
  longitud:           number
  personas_afectadas: number
  fuente:             Incident["source"]
  pendiente_validacion: boolean
  resumen?:           string
  created_at:         string
}

const SEVERITY_LEGENDS = [
  { label: "Crítico", color: "#bc1637" },
  { label: "Alto",    color: "#df5600" },
  { label: "Medio",   color: "#e9ac00" },
  { label: "Bajo",    color: "#00875d" },
]

const ENSO_KIND_LABELS: Record<EnsoSensorKind, string> = {
  index: "Índice ENSO · NOAA CPC",
  buoy: "Boya oceanográfica física",
  marine: "Estación costera · SST",
  basin: "Estación cuenca y lluvia",
}

const ENSO_LEVEL_LABELS: Record<EnsoLevel, { label: string; badge: string }> = {
  extreme: { label: "Anomalía extrema", badge: "border-rose-500/40 bg-rose-500/15 text-rose-300" },
  high: { label: "Nivel elevado", badge: "border-amber-500/40 bg-amber-500/15 text-amber-300" },
  moderate: { label: "Moderado", badge: "border-yellow-500/40 bg-yellow-500/15 text-yellow-200" },
  normal: { label: "Normal", badge: "border-sky-500/40 bg-sky-500/15 text-sky-300" },
}

const TYPE_LABELS: Record<Incident["type"], string> = {
  flood: "Inundación", fire: "Incendio", storm: "Tormenta", accident: "Accidente",
  looting: "Saqueo", violence: "Violencia", general: "Otra emergencia",
}

const SEVERITY_LABELS: Record<Incident["severity"], string> = {
  critical: "Crítica", high: "Alta", medium: "Media", low: "Baja",
}

const SOURCE_LABELS: Record<Incident["source"], string> = {
  citizen: "Reporte ciudadano", social: "Reporte en verificación", sensor: "Fuente oficial", camera: "Cámara",
}

const publicFetcher = (url: string) =>
  fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))

function formatMetric(value: number, suffix: string, digits = 1, signed = false) {
  const prefix = signed && value >= 0 ? "+" : ""
  return `${prefix}${value.toFixed(digits).replace(".", ",")} ${suffix}`
}

function formatPopulation(count: number) {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} M hab.`
  return `${Math.round(count / 1_000)} mil hab.`
}

export default function PublicMapPage() {
  const { point, choose, busy, locate, message, outside } = useLocation()
  const [filters, setFilters] = useState(false)
  const [showEnso, setShowEnso] = useState(false)
  const [reportId, setReportId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedSensorId, setSelectedSensorId] = useState<string | null>(null)
  const [viewportTarget, setViewportTarget] = useState<MapViewportTarget | null>(null)
  const [query, setQuery] = useState("")
  const [typeFilter, setTypeFilter] = useState<Incident["type"] | "all">("all")
  const [sourceFilter, setSourceFilter] = useState<Incident["source"] | "all">("all")
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("all")
  const [sortBy, setSortBy] = useState<IncidentSortBy>("recent")
  const [isEmbed, setIsEmbed] = useState(false)
  const [showShareModal, setShowShareModal] = useState(false)
  const [showAlertModal, setShowAlertModal] = useState(false)
  const [embedPreset, setEmbedPreset] = useState<"current" | "enso" | "flood">("current")
  const [copiedEmbed, setCopiedEmbed] = useState(false)
  const [origin, setOrigin] = useState(PUBLIC_APP_URL)
  const autoFocusedRef = useRef<string | null>(null)

  const focusLatam = () => setViewportTarget({ key: Date.now(), lat: -12, lng: -76, zoom: 3 })
  const focusWorld = () => setViewportTarget({ key: Date.now(), lat: 10, lng: -35, zoom: 2 })

  useEffect(() => {
    setOrigin(window.location.origin)
    const params = new URLSearchParams(window.location.search)
    if (params.get("embed") === "1") setIsEmbed(true)

    const reportParam = params.get("reporte")
    const incParam = params.get("incidente") || reportParam
    if (reportParam && /^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(reportParam)) {
      setReportId(reportParam)
    }
    if (incParam && /^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(incParam)) {
      setSelectedId(incParam)
    }

    const tipoParam = params.get("tipo")
    if (tipoParam && Object.hasOwn(TYPE_LABELS, tipoParam)) {
      setTypeFilter(tipoParam as Incident["type"])
    }
    const winParam = params.get("window")
    if (winParam === "all" || winParam === "24h" || winParam === "7d" || winParam === "30d") {
      setTimeWindow(winParam)
    }

    if (params.get("capa") === "enso") {
      setShowEnso(true)
      setViewportTarget({ key: Date.now(), lat: -12, lng: -76, zoom: 3 })
    }

    if (params.has("lat") && params.has("lng")) {
      const lat = Number(params.get("lat"))
      const lng = Number(params.get("lng"))
      const rawZoom = Number(params.get("zoom"))
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        const zoom = Number.isFinite(rawZoom) ? Math.min(16, Math.max(2, Math.round(rawZoom))) : 9
        setViewportTarget({ key: Date.now(), lat, lng, zoom })
      }
    }
  }, [])

  const getKey = (pageIndex: number, previousPageData: PublicIncidentsResponse | null) => {
    if (previousPageData && !previousPageData.hasMore) return null
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(pageIndex * PAGE_SIZE),
      window: timeWindow,
      sort: sortBy,
    })
    if (typeFilter !== "all") params.set("tipo", typeFilter)
    if (sourceFilter !== "all") params.set("fuente", sourceFilter)
    return `/api/public/incidentes?${params.toString()}`
  }

  const {
    data: pages,
    error,
    size,
    setSize,
    isValidating,
  } = useSWRInfinite<PublicIncidentsResponse>(getKey, publicFetcher, {
    refreshInterval: 10000,
    revalidateFirstPage: true,
    revalidateOnFocus: true,
  })

  const rawIncidents = useMemo(() => {
    if (!pages) return []
    const seen = new Set<string>()
    const merged: PublicIncident[] = []
    for (const page of pages) {
      for (const item of page.incidents ?? []) {
        if (!seen.has(item.id)) {
          seen.add(item.id)
          merged.push(item)
        }
      }
    }
    return merged
  }, [pages])

  const totalMatching = pages?.[0]?.total ?? rawIncidents.length
  const lastPage = pages?.[pages.length - 1]
  const hasMore = Boolean(lastPage?.hasMore)
  const loadingMore = isValidating && Boolean(pages && size > pages.length)

  const { data: ensoData, error: ensoError, isLoading: ensoLoading } = useSWR<EnsoSnapshot>(
    showEnso ? "/api/public/enso" : null,
    publicFetcher,
    { refreshInterval: 300000, revalidateOnFocus: false },
  )

  const incidents: Incident[] = useMemo(
    () =>
      rawIncidents.map((i) => ({
        id:             i.id,
        type:           i.tipo,
        severity:       i.severidad,
        location:       i.pendiente_validacion ? `${i.ubicacion} (en verificación)` : i.ubicacion,
        coordinates:    { lat: i.latitud, lng: i.longitud },
        affectedPeople: i.personas_afectadas,
        timestamp:      new Date(i.created_at),
        source:         i.fuente,
        sourceDetails:  i.resumen ? { ai_analysis: { summary: i.resumen } } : {},
        estado:         "activo",
      })),
    [rawIncidents],
  )

  const ensoSensors = useMemo(() => (showEnso ? ensoData?.sensors ?? [] : []), [showEnso, ensoData])

  const pendingCount = rawIncidents.filter((i) => i.pendiente_validacion).length
  const visibleIncidents = useMemo(() => incidents.filter((incident) =>
    incident.location.toLocaleLowerCase("es-AR").includes(query.trim().toLocaleLowerCase("es-AR"))
  ), [incidents, query])
  const totalAffected = useMemo(
    () => visibleIncidents.reduce((sum, item) => sum + (item.affectedPeople || 0), 0),
    [visibleIncidents],
  )
  const selectedSensor = point || busy || !showEnso ? undefined : ensoSensors.find((s) => s.id === selectedSensorId)
  const selected = point || busy || selectedSensor ? undefined : visibleIncidents.find((i) => i.id === selectedId) ??
    visibleIncidents.find((i) => i.id === reportId)
  const isMyReport = !!selected && selected.id === reportId && selected.source === "citizen"

  useEffect(() => {
    const targetId = selectedId || reportId
    if (!targetId || autoFocusedRef.current === targetId) return
    const match = visibleIncidents.find((i) => i.id === targetId)
    if (!match) return
    autoFocusedRef.current = targetId
    setViewportTarget({
      key: Date.now(),
      lat: match.coordinates.lat,
      lng: match.coordinates.lng,
      zoom: 10,
    })
  }, [selectedId, reportId, visibleIncidents])

  const currentMapSharePath = useMemo(() => {
    if (selected) return `/seguimiento/${selected.id}`
    const params = new URLSearchParams()
    if (showEnso) params.set("capa", "enso")
    if (typeFilter !== "all") params.set("tipo", typeFilter)
    if (timeWindow !== "all") params.set("window", timeWindow)
    const qs = params.toString()
    return qs ? `/mapa?${qs}` : "/mapa"
  }, [selected, showEnso, typeFilter, timeWindow])

  const currentMapShareText = useMemo(() => {
    if (selected) {
      return buildIncidentShareText({
        tipo: selected.type,
        severidad: selected.severity,
        ubicacion: selected.location,
        personasAfectadas: selected.affectedPeople,
      })
    }
    if (showEnso) {
      return "Monitoreo El Niño · Latinoamérica y alertas activas en tiempo real en Zntinel:"
    }
    return "Mapa global de emergencias, inundaciones y alertas verificadas en tiempo real en Zntinel:"
  }, [selected, showEnso])

  const embedSnippet = useMemo(() => {
    if (embedPreset === "enso") {
      return buildMapEmbedSnippet({ baseUrl: origin, enso: true })
    }
    if (embedPreset === "flood") {
      return buildMapEmbedSnippet({ baseUrl: origin, tipo: "flood", window: "30d" })
    }
    return buildMapEmbedSnippet({
      baseUrl: origin,
      enso: showEnso,
      tipo: typeFilter,
      window: timeWindow,
      lat: selected?.coordinates.lat,
      lng: selected?.coordinates.lng,
      zoom: selected ? 10 : undefined,
    })
  }, [embedPreset, origin, showEnso, typeFilter, timeWindow, selected])

  const toggleEnsoLayer = () => {
    if (!showEnso) {
      setShowEnso(true)
      setSelectedId(null)
      setReportId(null)
      choose(null)
      focusLatam()
    } else {
      setShowEnso(false)
      setSelectedSensorId(null)
      focusWorld()
    }
  }

  return (
    <div className="flex h-[100dvh] min-h-[360px] flex-col bg-[#0a0c10] text-foreground">
      {/* Header público (oculto en modo embed) */}
      {!isEmbed && (
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-[#0d1014] px-3 py-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link href="/" aria-label="Inicio de Zntinel" className="shrink-0"><Image src="/zntinel-logo-trimmed.png" alt="Zntinel" width={382} height={141} className="h-7 w-auto object-contain sm:h-11" priority /></Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-white sm:text-base">Mapa ciudadano</h1>
              <p className="hidden text-xs text-sky-300 sm:block">Mapa global de emergencias y sensores</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              className={showEnso
                ? "h-11 shrink-0 border-amber-400/60 bg-amber-400/15 px-2.5 text-amber-200 hover:bg-amber-400/20 sm:px-3.5"
                : "h-11 shrink-0 px-2.5 sm:px-3.5"}
              aria-pressed={showEnso}
              onClick={toggleEnsoLayer}
            >
              <Waves className="size-4 text-amber-400" />
              <span className="hidden min-[380px]:inline">El Niño</span>
              <span className="hidden md:inline">· LatAm</span>
            </Button>
            <Button variant="outline" className="h-11 shrink-0 px-2.5 sm:px-3.5" aria-expanded={filters} onClick={() => setFilters(!filters)}>
              <Search className="size-4" />
              <span className="hidden min-[360px]:inline">Filtros</span>
              {query || typeFilter !== "all" || sourceFilter !== "all" || timeWindow !== "all" || sortBy !== "recent" ? " •" : ""}
            </Button>
            <Button
              variant="outline"
              className="h-11 shrink-0 border-rose-500/35 bg-rose-500/10 px-2.5 text-rose-200 hover:bg-rose-500/20 sm:px-3.5"
              onClick={() => setShowAlertModal(true)}
            >
              <BellRing className="size-4" />
              <span className="hidden md:inline">Alertas</span>
            </Button>
            <Button
              variant="outline"
              className="h-11 shrink-0 border-emerald-500/35 bg-emerald-500/10 px-2.5 text-emerald-200 hover:bg-emerald-500/20 sm:px-3.5"
              onClick={() => setShowShareModal(true)}
            >
              <Share2 className="size-4" />
              <span className="hidden sm:inline">Compartir</span>
            </Button>
          </div>
        </header>
      )}

      {showEnso && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-[#12161f] px-3 py-2 text-xs sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <Globe2 className="size-3.5 shrink-0" />
              El Niño · LatAm
            </span>
            {ensoLoading && <span className="text-zinc-400">Consultando sensores NOAA y Copernicus…</span>}
            {ensoError && <span className="text-red-300">Sensores regionales temporalmente no disponibles.</span>}
            {ensoData && ensoData.indices.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {ensoData.indices.filter((idx) => idx.id === "nino12" || idx.id === "nino34").map((idx) => (
                  <span key={idx.id} className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 font-mono text-[11px] text-amber-200">
                    {idx.name}: {formatMetric(idx.anomalyC, "°C", 1, true)}
                  </span>
                ))}
                {ensoData.cpcWeek && <span className="hidden text-[11px] text-zinc-400 lg:inline">NOAA CPC ({ensoData.cpcWeek})</span>}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={focusLatam} className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 hover:border-amber-400/60 hover:text-white">
              <Globe2 className="size-3.5 text-amber-400" />Latinoamérica
            </button>
            <button type="button" onClick={focusWorld} className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 hover:border-sky-400/60 hover:text-white">
              <Compass className="size-3.5 text-sky-400" />Vista global
            </button>
          </div>
        </div>
      )}

      {filters && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-zinc-800 bg-[#0d1014] px-4 py-2.5 sm:px-6">
        <label className="flex h-9 min-w-0 basis-full items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-zinc-400 sm:max-w-xs sm:flex-1 sm:basis-auto">
          <Search className="h-4 w-4 shrink-0" />
          <span className="sr-only">Buscar zona</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrar por ubicación..." className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-500" />
        </label>
        <select aria-label="Filtrar por período" value={timeWindow} onChange={(e) => { setTimeWindow(e.target.value as TimeWindow); void setSize(1) }}
          className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none focus:border-cyan-400 sm:flex-none">
          <option value="all">Todo el período</option>
          <option value="24h">Últimas 24 h</option>
          <option value="7d">Últimos 7 días</option>
          <option value="30d">Últimos 30 días</option>
        </select>
        <select aria-label="Ordenar incidentes" value={sortBy} onChange={(e) => { setSortBy(e.target.value as IncidentSortBy); void setSize(1) }}
          className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none focus:border-cyan-400 sm:flex-none">
          <option value="recent">Más recientes</option>
          <option value="severity">Mayor gravedad</option>
          <option value="affected">Más afectados</option>
        </select>
        <select aria-label="Filtrar por tipo" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value as Incident["type"] | "all"); void setSize(1) }}
          className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none focus:border-cyan-400 sm:flex-none">
          <option value="all">Todos los tipos</option>
          {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Filtrar por origen" value={sourceFilter} onChange={(e) => { setSourceFilter(e.target.value as Incident["source"] | "all"); void setSize(1) }}
          className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none focus:border-cyan-400 sm:flex-none">
          <option value="all">Todos los orígenes</option>
          <option value="citizen">Ciudadanos</option>
          <option value="social">Redes sociales</option>
          <option value="sensor">Fuentes oficiales</option>
          <option value="camera">Cámaras</option>
        </select>
        <button className="h-10 px-2 text-sm text-sky-300" onClick={() => { setQuery(""); setTypeFilter("all"); setSourceFilter("all"); setTimeWindow("all"); setSortBy("recent"); void setSize(1) }}>Limpiar</button>
      </div>}

      {/* Aviso de verificación */}
      {pendingCount > 0 && (
        <div className="flex shrink-0 items-center gap-2 border-b border-yellow-500/20 bg-yellow-500/5 px-4 py-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-yellow-400" />
          <p className="text-xs text-yellow-300/90">Algunos reportes de redes están en verificación.</p>
        </div>
      )}

      {/* Mapa */}
      <div className="relative min-h-48 flex-1">
        <MapInner
          incidents={visibleIncidents}
          ensoSensors={ensoSensors}
          point={isEmbed ? null : point}
          selected={selected}
          selectedSensor={selectedSensor}
          viewportTarget={viewportTarget}
          onSelect={id => { autoFocusedRef.current = id; choose(null); setSelectedSensorId(null); setSelectedId(id); setFilters(false) }}
          onSelectSensor={id => { choose(null); setSelectedId(null); setReportId(null); setSelectedSensorId(id); setFilters(false) }}
          onChange={value => { if (isEmbed) return; setSelectedId(null); setSelectedSensorId(null); setReportId(null); setFilters(false); choose(value) }}
        />

        {/* Barra flotante compacta para modo embed en medios */}
        {isEmbed && (
          <div className="absolute right-3 top-3 z-[1000] flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-700/80 bg-zinc-950/90 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white pr-1">
              <span className="size-2 rounded-full bg-rose-500 animate-pulse" />
              Zntinel en vivo
            </span>
            <button
              type="button"
              onClick={toggleEnsoLayer}
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                showEnso
                  ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white"
              }`}
            >
              <Waves className="size-3 text-amber-400" />
              El Niño
            </button>
            <a
              href={selected ? `/seguimiento/${selected.id}` : "/mapa"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              Abrir / Reportar <ArrowUpRight className="size-3" />
            </a>
          </div>
        )}

        {/* Error de carga */}
        {error && (
          <div className="absolute left-16 right-3 top-3 z-[1000] rounded-md border border-red-500/30 bg-red-950/80 p-3 text-center text-xs text-red-300 backdrop-blur-sm">
            No pudimos actualizar los incidentes. Podés marcar un lugar igual.
          </div>
        )}

        {selectedSensor && (
          <div role="status" className="absolute left-14 right-3 top-3 z-[1000] mx-auto max-w-sm rounded-xl border border-amber-500/40 bg-zinc-950/95 p-4 shadow-xl shadow-black/50 backdrop-blur-sm sm:inset-x-auto sm:left-16">
            <div className="flex items-start gap-3">
              <span className="rounded-full bg-amber-400/15 p-2 text-amber-300"><Waves className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-amber-300">{ENSO_KIND_LABELS[selectedSensor.kind]}</p>
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${ENSO_LEVEL_LABELS[selectedSensor.level].badge}`}>
                    {ENSO_LEVEL_LABELS[selectedSensor.level].label}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-white">{selectedSensor.name}</p>
                <p className="text-xs text-zinc-400">{selectedSensor.country} · {selectedSensor.region}</p>

                <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-xs">
                  {selectedSensor.metrics.sstC !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Temp. mar (SST)</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.sstC, "°C")}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.sstAnomalyC !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Anomalía ENSO</span>
                      <span className="font-mono font-semibold text-amber-300">{formatMetric(selectedSensor.metrics.sstAnomalyC, "°C", 1, true)}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.waveHeightM !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Oleaje</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.waveHeightM, "m")}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.rain24hMm !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Lluvia 24h</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.rain24hMm, "mm")}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.riverDischargeM3s !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Caudal GloFAS</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.riverDischargeM3s, "m³/s", 1)}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.airTempC !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Temp. aire</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.airTempC, "°C")}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.pressureHpa !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Presión</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.pressureHpa, "hPa", 0)}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.windKmh !== undefined && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Viento</span>
                      <span className="font-mono font-semibold text-white">{formatMetric(selectedSensor.metrics.windKmh, "km/h", 0)}</span>
                    </div>
                  )}
                  {selectedSensor.metrics.areaPopulation !== undefined && (
                    <div className="col-span-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5">
                      <span className="block text-[10px] text-zinc-400">Población del área monitoreada</span>
                      <span className="font-mono font-semibold text-sky-200">{formatPopulation(selectedSensor.metrics.areaPopulation)}</span>
                    </div>
                  )}
                </div>

                <p className="mt-2.5 text-[11px] text-zinc-400">
                  Fuente: <span className="text-zinc-200">{selectedSensor.source}</span> · {new Date(selectedSensor.observedAt).toLocaleString("es-AR")}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-zinc-500">Informativo · No genera despachos</span>
                  <a href={selectedSensor.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-amber-300 hover:underline">
                    Fuente <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
              <button type="button" aria-label="Cerrar sensor" onClick={() => setSelectedSensorId(null)} className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
          </div>
        )}

        {selected && !error && (
          <div role="status" className="absolute left-16 right-3 top-3 z-[1000] mx-auto max-w-sm rounded-xl border border-zinc-700 bg-zinc-950/95 p-4 shadow-xl shadow-black/40 backdrop-blur-sm sm:inset-x-auto sm:left-16">
            <div className="flex items-start gap-3">
              <span className="rounded-full bg-cyan-500/15 p-2 text-cyan-400"><MapPin className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-wide text-cyan-400">{isMyReport ? "Tu reporte está en el mapa" : SOURCE_LABELS[selected.source]}</p>
                <p className="mt-1 text-sm font-semibold text-white">{TYPE_LABELS[selected.type]} · {selected.location}</p>
                {selected.sourceDetails.ai_analysis?.summary && (
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">{selected.sourceDetails.ai_analysis.summary}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300">
                    Gravedad {SEVERITY_LABELS[selected.severity]}
                  </span>
                  {selected.affectedPeople > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                      <Users className="size-3" />
                      {selected.affectedPeople.toLocaleString("es-AR")} personas afectadas
                    </span>
                  ) : (
                    <span className="text-xs text-zinc-400">Sin evacuados reportados</span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-zinc-500">{selected.timestamp.toLocaleString("es-AR")} {selected.source === "citizen" ? "· Ubicación aproximada" : ""}</p>
                <div className="mt-3 space-y-2 border-t border-zinc-800 pt-2.5">
                  <ShareAlertBar
                    compact
                    urlPath={`/seguimiento/${selected.id}`}
                    shareText={buildIncidentShareText({
                      tipo: selected.type,
                      severidad: selected.severity,
                      ubicacion: selected.location,
                      personasAfectadas: selected.affectedPeople,
                    })}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/seguimiento/${selected.id}`}
                      target={isEmbed ? "_blank" : undefined}
                      rel={isEmbed ? "noopener noreferrer" : undefined}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:underline"
                    >
                      {isMyReport ? "Ver seguimiento de tu reporte" : "Seguimiento y tarjeta"} <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    {!isEmbed && (
                      <button
                        type="button"
                        onClick={() => setShowAlertModal(true)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-300 hover:underline"
                      >
                        <BellRing className="size-3.5" /> Alertas en esta zona
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <button type="button" aria-label="Cerrar detalle" onClick={() => { setSelectedId(null); setReportId(null) }} className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
          </div>
        )}
        {!point && pages && !error && visibleIncidents.length === 0 && (
          <div className="pointer-events-none absolute left-16 right-3 top-3 z-[1000] mx-auto max-w-xs rounded-lg border border-zinc-700 bg-zinc-950/95 p-3 text-center text-xs text-zinc-300">
            {totalMatching === 0 && typeFilter === "all" && sourceFilter === "all" && timeWindow === "all" && !query.trim()
              ? "Todavía no hay incidentes activos."
              : "No hay incidentes con estos filtros."}
          </div>
        )}

        {/* Leyenda */}
        <div className="absolute bottom-6 left-3 z-[1000] hidden rounded-md border border-zinc-700/60 bg-black/85 p-2.5 backdrop-blur-sm sm:block">
          <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-400">Severidad</p>
          <div className="space-y-1">
            {SEVERITY_LEGENDS.map(({ label, color }) => (
              <div key={label} className="flex items-center gap-1.5">
                <div className="h-2 w-2 rounded-full" style={{ background: color }} />
                <span className="text-xs text-zinc-200">{label}</span>
              </div>
            ))}
          </div>
          {showEnso && (
            <div className="mt-2 border-t border-zinc-800 pt-2">
              <div className="flex items-center gap-1.5">
                <div className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-amber-400" />
                <span className="text-[11px] text-amber-200">Sensores El Niño</span>
              </div>
            </div>
          )}
        </div>

        {/* Conteo por tipo y paginación */}
        <div className="absolute bottom-6 right-3 z-[1000] flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-zinc-700/60 bg-zinc-950/90 px-3 py-2 text-xs text-zinc-300 backdrop-blur-sm">
          <span className="pointer-events-none inline-flex items-center">
            <span className="mr-2 inline-block h-2 w-2 rounded-full bg-emerald-400" />
            {pages ? `${visibleIncidents.length} de ${totalMatching}` : "—"} incidentes activos
          </span>
          {totalAffected > 0 && (
            <span className="pointer-events-none inline-flex items-center gap-1 border-l border-zinc-700 pl-2 font-semibold text-rose-300">
              <Users className="size-3" />
              {totalAffected.toLocaleString("es-AR")} afectados
            </span>
          )}
          {showEnso && ensoData && (
            <span className="pointer-events-none border-l border-zinc-700 pl-2 text-amber-300">
              {ensoData.sensors.length} sensores LatAm
            </span>
          )}
          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void setSize(size + 1)}
              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
            >
              {loadingMore ? <Loader2 className="size-3 animate-spin" /> : <ChevronDown className="size-3" />}
              Cargar más ({Math.min(PAGE_SIZE, Math.max(0, totalMatching - rawIncidents.length))})
            </button>
          )}
        </div>
      </div>

      {!isEmbed && (
        <footer className="shrink-0 border-t border-zinc-800 bg-[#10151c] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="font-semibold text-white">{point ? "¿Es acá el incidente?" : "¿Dónde pasó?"}</p>
              <p className={message ? "text-sm text-amber-300" : "text-sm text-zinc-300"}>
                {message || (point ? "Arrastrá el marcador azul para ajustar el lugar." : "Tocá el mapa o buscá la dirección al reportar.")}
              </p>
            </div>
            <div className="flex gap-2">
              {point ? <Button variant="outline" className="h-12" onClick={() => choose(null)}>Borrar</Button> :
                <Button variant="outline" className="h-12 px-3" aria-label="Usar mi ubicación" disabled={busy}
                  onClick={() => { setReportId(null); setSelectedId(null); setSelectedSensorId(null); void locate() }}>
                  {busy ? <Loader2 className="animate-spin" /> : <LocateFixed />}<span className="hidden min-[440px]:inline">Mi ubicación</span>
                </Button>}
              <Button className="h-12 flex-1 bg-red-600 text-base font-semibold text-white hover:bg-red-700 sm:px-7"
                disabled={outside || busy} onClick={() => {
                  try {
                    if (point) sessionStorage.setItem("report-point", JSON.stringify(point))
                    else sessionStorage.removeItem("report-point")
                  } catch { /* El formulario también permite elegir el lugar. */ }
                  window.location.assign("/reportar")
                }}>
                <MapPinPlus />{point ? "Reportar acá" : "Reportar incidente"}
              </Button>
            </div>
          </div>
        </footer>
      )}

      {showShareModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compartir o insertar mapa en vivo"
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="w-full max-w-lg space-y-5 rounded-2xl border border-zinc-700 bg-[#0f141b] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Compartir o insertar mapa en vivo</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Difundí alertas por WhatsApp y X o integrá el mapa interactivo en medios, portales y organismos.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar ventana de compartir"
                onClick={() => setShowShareModal(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {selected ? "Compartir alerta seleccionada" : "Compartir vista actual"}
              </p>
              <ShareAlertBar urlPath={currentMapSharePath} shareText={currentMapShareText} />
            </div>

            <div className="space-y-3 border-t border-zinc-800 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
                  <Code2 className="size-4" />
                  Insertar en medios / web (iframe)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["current", "Vista actual"],
                      ["enso", "El Niño · LatAm"],
                      ["flood", "Inundaciones"],
                    ] as const
                  ).map(([presetKey, label]) => (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => setEmbedPreset(presetKey)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        embedPreset === presetKey
                          ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                          : "border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-300 select-all">
                {embedSnippet}
              </pre>

              <Button
                type="button"
                variant="outline"
                className="h-10 w-full border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(embedSnippet)
                    setCopiedEmbed(true)
                    toast.success("Código iframe copiado")
                    setTimeout(() => setCopiedEmbed(false), 2000)
                  } catch {
                    toast.error("Seleccioná el bloque superior para copiarlo")
                  }
                }}
              >
                {copiedEmbed ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />}
                {copiedEmbed ? "Código HTML copiado" : "Copiar código HTML (iframe)"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ZoneAlertModal
        open={showAlertModal}
        onClose={() => setShowAlertModal(false)}
        initialZone={
          selected
            ? {
                name: selected.location,
                lat: selected.coordinates.lat,
                lng: selected.coordinates.lng,
                radiusKm: 50,
              }
            : point
              ? {
                  name: point.nombre || "Zona seleccionada en el mapa",
                  lat: point.lat,
                  lng: point.lng,
                  radiusKm: 50,
                }
              : undefined
        }
      />
    </div>
  )
}
