"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import dynamic from "next/dynamic"
import { MapPin, Layers, Eye, Search, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { mutate } from "swr"
import { dispatchResourceWithLifecycle, restoreResourceTimersOnMount } from "@/hooks/use-resource-lifecycle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { toast } from "sonner"
import type { Incident, IncidentSource, IncidentType } from "@/lib/types"
import { dispatchSelectedResources } from "@/lib/resource-dispatch"
import { useIncidents, useResources } from "./crisis-map/use-map-data"
import { IncidentIcon, SourceIcon, severityColorClass, sourceLabel, incidentTypeLabel } from "./crisis-map/incident-helpers"
import { IncidentDetailModal, DeployModal } from "./crisis-map/map-modals"
import { IncidentDispatchCard } from "./incident-dispatch-card"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"

// ---------------------------------------------------------------------------
// Lazy-load de componentes Leaflet (sólo cliente)
// ---------------------------------------------------------------------------

// Single dynamic import of the complete map component — fixes the bug where
// individual dynamic imports broke React reconciliation and prevented new
// markers from appearing without a page reload.
const MapInner = dynamic(
  () => import("./crisis-map/map-inner").then((m) => m.MapInner),
  { ssr: false }
)

const SOURCE_TYPES: IncidentSource[] = ["social", "sensor", "camera", "citizen"]
const LIST_PAGE_SIZE = 25
const INCIDENT_TYPES: Array<{ value: IncidentType; label: string }> = [
  { value: "flood", label: "Inundación" },
  { value: "fire", label: "Incendio" },
  { value: "storm", label: "Tormenta" },
  { value: "looting", label: "Saqueo" },
  { value: "violence", label: "Violencia" },
  { value: "accident", label: "Accidente" },
  { value: "general", label: "General" },
]

const SEVERITY_LEGENDS = [
  { label: "Crítica", color: "bg-primary" },
  { label: "Alta",     color: "bg-accent" },
  { label: "Media",   color: "bg-yellow-500" },
  { label: "Baja",      color: "bg-success" },
]

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

export function CrisisMap() {
  const containerRef = useRef<HTMLDivElement>(null)
  const openedIncidentRef = useRef<string | null>(null)
  const [isClient, setIsClient] = useState(false)
  const [leafletCssLoaded, setLeafletCssLoaded] = useState(false)
  const [selectedIncident,   setSelectedIncident]   = useState<Incident | null>(null)
  const [showDeployModal,    setShowDeployModal]     = useState(false)
  const [showBlockchainModal, setShowBlockchainModal] = useState(false)
  const [viewMode,           setViewMode]           = useState<"activo" | "atendido">("activo")
  const [historyType,        setHistoryType]        = useState<IncidentType | "all">("all")
  const [searchQuery,        setSearchQuery]        = useState("")
  const [visibleListCount,   setVisibleListCount]   = useState(LIST_PAGE_SIZE)
  const [activeLayers,       setActiveLayers]       = useState<IncidentSource[]>(["social", "sensor", "camera", "citizen"])
  const [tileStyle, setTileStyle] = useState<("satellite" | "street" | "topo")>("street")
  const [deployingResources, setDeployingResources] = useState(false)
  const [deploySuccess,      setDeploySuccess]      = useState(false)
  const [selectedCounts,     setSelectedCounts]     = useState<Record<string, number>>({})

  // ── Data ──────────────────────────────────────────────────────────────────
  const { incidents: dbIncidents, error: incidentError, mutate: refreshIncidents } = useIncidents(viewMode)
  const { data: dbRecursos, mutate: mutateRecursos }        = useResources()

  // All incidents come from the database (real + respawned)
  const incidents: Incident[] = dbIncidents
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("incidente")
    if (!id || openedIncidentRef.current === id || !containerRef.current?.getClientRects().length) return
    const incident = dbIncidents.find(item => item.id === id)
    if (incident) { openedIncidentRef.current = id; setSelectedIncident(incident) }
  }, [dbIncidents])

  const resourceGroups = useMemo(() => {
    if (!dbRecursos) return []
    const groups: Record<string, { tipo: string; ids: string[]; availableIds: string[] }> = {}
    for (const r of dbRecursos) {
      if (!groups[r.tipo]) groups[r.tipo] = { tipo: r.tipo, ids: [], availableIds: [] }
      groups[r.tipo].ids.push(r.id)
      if (r.estado === "available") groups[r.tipo].availableIds.push(r.id)
    }
    return Object.values(groups)
  }, [dbRecursos])

  useEffect(() => {
    setIsClient(true)

    // Injectar CSS de Leaflet (CSP permite https://unpkg.com via connect-src)
    let cancelled = false
    fetch("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css")
      .then((r) => r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((css) => {
        if (cancelled) return
        const style = document.createElement("style")
        style.dataset.leaflet = "true"
        style.textContent = css
        document.head.appendChild(style)
        setLeafletCssLoaded(true)
      })
      .catch((err) => {
        console.error("[CrisisMap] Failed to load Leaflet CSS:", err)
        // En Vercel/prod puede haber CSP estricto. Mostrar el mapa de todas formas
        // (Leaflet puede funcionar sin su CSS, sólo se ve menos bonito)
        setLeafletCssLoaded(true)
      })

    restoreResourceTimersOnMount().catch((err) => console.error("[CrisisMap] Error restoring resource timers:", err))

    return () => {
      cancelled = true
      const style = document.querySelector("style[data-leaflet]")
      if (style) style.remove()
    }
  }, [])

  // ── Layer filter ─────────────────────────────────────────────────────────
  const toggleLayer = (layer: IncidentSource) => {
    setActiveLayers((prev) =>
      prev.includes(layer) ? prev.filter((l) => l !== layer) : [...prev, layer]
    )
  }

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("es-AR")
    return incidents.filter((i) =>
      activeLayers.includes(i.source) &&
      (historyType === "all" || i.type === historyType) &&
      (!q || i.location.toLocaleLowerCase("es-AR").includes(q))
    )
  }, [incidents, activeLayers, historyType, searchQuery])

  const paginatedListIncidents = useMemo(
    () => filteredIncidents.slice(0, visibleListCount),
    [filteredIncidents, visibleListCount],
  )

  const sourceCounts = useMemo(() => {
    const counts: Record<IncidentSource, number> = { social: 0, sensor: 0, camera: 0, citizen: 0 }
    for (const i of incidents) {
      if (i.source in counts) counts[i.source]++
    }
    return counts
  }, [incidents])

  const severityCounts = useMemo(() => {
    const counts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 }
    for (const i of filteredIncidents) {
      if (i.severity in counts) counts[i.severity]++
    }
    return counts
  }, [filteredIncidents])

  // ── Deploy handlers ───────────────────────────────────────────────────────
  const handleOpenDeploy = () => {
    setDeploySuccess(false)
    setSelectedCounts({})
    mutateRecursos()
    setShowDeployModal(true)
  }

  const handleCloseDeploy = () => {
    setShowDeployModal(false)
    setDeploySuccess(false)
    setSelectedCounts({})
    mutateRecursos()
  }

  const adjustCount = (tipo: string, delta: number, max: number) => {
    setSelectedCounts((prev) => {
      const next = Math.min(max, Math.max(0, (prev[tipo] ?? 0) + delta))
      return { ...prev, [tipo]: next }
    })
  }

  const handleConfirmDeploymentTransition = () => {
    const totalSelected = Object.values(selectedCounts).reduce((a, b) => a + b, 0)
    if (totalSelected === 0) {
      toast.error("Seleccioná al menos un recurso para despachar")
      return
    }
    setShowDeployModal(false)
    setShowBlockchainModal(true)
  }

  const handleMarkerClick = (incident: Incident) => {
    const scrollY = window.scrollY
    setSelectedIncident(incident)
    // Radix focus management can scroll the map's trigger into view when the detail dialog opens.
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY, behavior: "instant" })
      setTimeout(() => window.scrollTo({ top: scrollY, behavior: "instant" }), 0)
    })
  }

  const handleCloseConfirmDispatch = () => {
    setShowBlockchainModal(false)
    setSelectedIncident(null)
    setSelectedCounts({})
  }

  const handleDeployResources = async () => {
    const totalSelected = Object.values(selectedCounts).reduce((a, b) => a + b, 0)
    if (totalSelected === 0) {
      throw new Error("Seleccioná al menos un recurso para despachar")
    }

    const incidenteId = selectedIncident?.id
    const idsToDispatch = resourceGroups.flatMap((g) =>
      g.availableIds.slice(0, selectedCounts[g.tipo] ?? 0)
    )

    if (idsToDispatch.length !== totalSelected) throw new Error("Cambió la disponibilidad de recursos. Revisá la selección.")
    setDeployingResources(true)
    try {
      await dispatchSelectedResources(incidenteId, idsToDispatch, {
        dispatch: (incidentId, resourceId) => dispatchResourceWithLifecycle(incidentId, resourceId),
      })
    } finally {
      setDeployingResources(false)
      await Promise.allSettled([mutateRecursos(), mutate("/api/incidentes?estado=activo"), mutate("/api/incidentes?estado=atendido"), mutate("/api/analytics")])
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div ref={containerRef} className="relative flex h-full w-full flex-col overflow-visible rounded-lg lg:overflow-hidden border border-[#30373c] bg-[#0f1417] shadow-[0_8px_24px_rgba(0,0,0,.16)]">
      {incidentError && <div role="alert" className="border-b border-red-400/30 bg-red-400/10 p-3 text-xs text-red-200">No se pudieron consultar los incidentes. No se puede confirmar que el mapa esté actualizado.<button onClick={() => void refreshIncidents()} className="ml-2 underline">Reintentar carga del mapa</button></div>}
      {/* ── Map header ─────────────────────────────────────────────── */}
      <div className="sticky top-0 z-[1000] flex min-h-12 w-full shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-[#30373c] bg-[#12171a] px-3 py-2">
        <div className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto sm:flex-1">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          <h2 className="truncate text-xs font-semibold text-foreground sm:text-sm">
            Mapa de incidentes
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Vistas del mapa: siempre visibles para cambiar rápidamente de cartografía */}
          <div className="flex items-center rounded-md border border-border bg-secondary/40 p-0.5" role="group" aria-label="Vistas del mapa">
            {([
              { id: "street", label: "Oscuro", desc: "Mapa táctico" },
              { id: "satellite", label: "Satélite", desc: "Imagen aérea" },
              { id: "topo", label: "Topo", desc: "Relieve" },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.desc}
                aria-pressed={tileStyle === opt.id}
                onClick={() => setTileStyle(opt.id)}
                className={cn(
                  "flex items-center gap-1 rounded px-1.5 py-1 text-[10px] transition-colors sm:px-2",
                  tileStyle === opt.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <Eye className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          {/* Layer filter */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-6 gap-1 border-border px-2 text-[10px]">
                <Layers className="h-3 w-3" />
                Capas ({activeLayers.length})
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-3" align="end">
              <div className="space-y-3">
                <p className="text-xs font-medium text-foreground">Filter by Source</p>
                <div className="space-y-2">
                  {SOURCE_TYPES.map((layer) => (
                    <label key={layer} className="flex items-center gap-2 cursor-pointer">
                      <Checkbox
                        checked={activeLayers.includes(layer)}
                        onCheckedChange={() => toggleLayer(layer)}
                      />
                      <div className="flex items-center gap-1.5">
                        <SourceIcon source={layer} />
                        <span className="text-xs">{sourceLabel(layer)}</span>
                      </div>
                      <Badge variant="outline" className="ml-auto text-[10px] h-5">
                        {sourceCounts[layer]}
                      </Badge>
                    </label>
                  ))}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* Severity badges */}
          {(["critical", "high", "medium", "low"] as const).map((sev) => {
            const colorMap = {
              critical: "border-primary/50 bg-primary/10 text-primary",
              high:     "border-accent/50 bg-accent/10 text-accent",
              medium:   "border-yellow-500/50 bg-yellow-500/10 text-yellow-400",
              low:      "border-success/50 bg-success/10 text-success",
            }
            const labelMap = { critical: "Crítica", high: "Alta", medium: "Media", low: "Baja" }
            return (
              <Badge
                key={sev}
                variant="outline"
                className={cn("hidden text-[10px] 2xl:inline-flex", colorMap[sev])}
              >
                {severityCounts[sev]} {labelMap[sev]}
              </Badge>
            )
          })}
        </div>
      </div>

      {/* ── Incident list panel ────────────────────────────────────── */}
      <div className="relative z-10 mt-0 w-full rounded-none border-b border-border bg-card/95 backdrop-blur-sm shadow-none md:absolute md:right-3 md:top-14 md:z-[1000] md:w-72 md:max-h-[420px] md:rounded-lg md:border md:shadow-xl">
        <div className="flex flex-col border-b border-border bg-card rounded-t-lg">
          <div className="flex border-b border-border/60">
            <button
              onClick={() => { setViewMode("activo"); setVisibleListCount(LIST_PAGE_SIZE) }}
              className={cn(
                "flex-1 py-2 text-[10px] font-semibold transition-all border-b-2 text-center cursor-pointer",
                viewMode === "activo"
                  ? "border-primary text-primary bg-primary/5"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/20"
              )}
            >
              Activos ({viewMode === "activo" ? filteredIncidents.length : 0})
            </button>
            <button
              onClick={() => { setViewMode("atendido"); setVisibleListCount(LIST_PAGE_SIZE) }}
              className={cn(
                "flex-1 py-2 text-[10px] font-semibold transition-all border-b-2 text-center cursor-pointer",
                viewMode === "atendido"
                  ? "border-accent text-accent bg-accent/5"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/20"
              )}
            >
              Historial ({viewMode === "atendido" ? filteredIncidents.length : 0})
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-secondary/10">
            <p className="text-[9px] font-medium text-muted-foreground">
              {viewMode === "activo" ? "Incidentes en seguimiento" : "Incidentes atendidos"}
            </p>
            <label className="group flex items-center gap-1.5 rounded-md border border-border bg-secondary/30 px-2 py-0.5 text-[9px] text-foreground transition-colors hover:border-primary/40">
              <Eye className="size-3 shrink-0 opacity-80" aria-hidden="true" />
              <span className="sr-only">Filtrar por tipo de incidente</span>
              <select
                value={historyType}
                onChange={(event) => { setHistoryType(event.target.value as IncidentType | "all"); setVisibleListCount(LIST_PAGE_SIZE) }}
                className="h-5 max-w-[108px] cursor-pointer appearance-none bg-transparent pr-4 text-[9px] font-semibold text-foreground outline-none [color-scheme:dark] [background-image:linear-gradient(45deg,transparent_50%,currentColor_50%),linear-gradient(135deg,currentColor_50%,transparent_50%)] [background-position:calc(100%-7px)_8px,calc(100%-3px)_8px] [background-size:4px_4px,4px_4px] [background-repeat:no-repeat] [&>option]:bg-[#080b0d] [&>option]:text-foreground"
                aria-label="Filtrar por tipo de incidente"
              >
                <option value="all">Todos</option>
                {INCIDENT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </select>
            </label>
            {viewMode === "activo" ? (
              <Badge variant="outline" className="text-[8px] h-4 border-primary/50 text-primary animate-pulse px-1.5">LIVE</Badge>
            ) : (
              <Badge variant="outline" className="text-[8px] h-4 border-emerald-500/50 text-emerald-400 gap-1 px-1.5 font-mono">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                HISTORIAL
              </Badge>
            )}
          </div>
          <div className="border-t border-border/50 px-2.5 py-1.5">
            <label className="flex h-7 items-center gap-1.5 rounded-md border border-border bg-secondary/20 px-2 text-muted-foreground">
              <Search className="size-3 shrink-0" />
              <input
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setVisibleListCount(LIST_PAGE_SIZE) }}
                placeholder="Buscar ubicación..."
                className="min-w-0 flex-1 bg-transparent text-[11px] text-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
          </div>
        </div>
        <div className="overflow-y-auto max-h-48 p-2 space-y-1.5 custom-scrollbar md:max-h-[330px]">
          {filteredIncidents.length === 0 ? (
            <p className="text-[10px] text-muted-foreground text-center py-4">No hay incidentes para mostrar</p>
          ) : (
            <>
            {paginatedListIncidents.map((incident) => (
              <button
                key={incident.id}
                onClick={() => setSelectedIncident(incident)}
                className={cn(
                  "w-full text-left rounded-lg border p-2 transition-all hover:bg-secondary/50 hover:scale-[1.01] cursor-pointer",
                  viewMode === "activo"
                    ? (incident.severity === "critical" ? "border-primary/50 bg-primary/5" :
                       incident.severity === "high"     ? "border-accent/50 bg-accent/5"   : "border-border")
                    : (incident.estado === "activo" || incident.sourceDetails.pending_confirmation
                        ? "border-yellow-500/30 bg-yellow-500/5 hover:border-yellow-500/50 hover:bg-yellow-500/10"
                        : "border-emerald-500/20 bg-emerald-500/5 hover:border-emerald-500/40")
                )}
              >
                <div className="flex items-start gap-2">
                  <div className={cn("rounded-full p-1.5 flex items-center justify-center shrink-0", 
                    viewMode === "activo" ? severityColorClass(incident.severity) : (incident.estado === "activo" || incident.sourceDetails.pending_confirmation ? "bg-yellow-500/10 text-yellow-400" : "bg-emerald-500/10 text-emerald-400")
                  )}>
                    <IncidentIcon type={incident.type} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium text-foreground truncate">{incident.location}</p>
                      {viewMode === "atendido" && (
                        incident.estado === "activo" || incident.sourceDetails.pending_confirmation ? (
                          <Badge variant="outline" className="text-[7px] h-3 px-1 border-yellow-500/40 text-yellow-400 font-mono shrink-0 animate-pulse">
                            PENDING
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[7px] h-3 px-1 border-emerald-500/30 text-emerald-400 font-mono shrink-0">
                            ATENDIDO
                          </Badge>
                        )
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-[9px] h-4 px-1">
                        {incidentTypeLabel(incident.type)}
                      </Badge>
                      <span className={incident.affectedPeople > 0 ? "text-[9px] font-semibold text-rose-300" : "text-[9px] text-muted-foreground"}>
                        {incident.affectedPeople > 0 ? `${incident.affectedPeople.toLocaleString("es-AR")} afectados` : "Sin evacuados"}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
            {filteredIncidents.length > visibleListCount && (
              <button
                type="button"
                onClick={() => setVisibleListCount((prev) => prev + LIST_PAGE_SIZE)}
                className="flex w-full items-center justify-center gap-1 rounded-md border border-border bg-secondary/30 py-1.5 text-[10px] font-medium text-foreground hover:bg-secondary/60"
              >
                <ChevronDown className="size-3" />
                Mostrar más ({filteredIncidents.length - visibleListCount} restantes)
              </button>
            )}
            </>
          )}
        </div>
      </div>

      {/* ── Leaflet Map ─────────────────────────────────────────────── */}
      {isClient && leafletCssLoaded ? (
        <div className="relative isolate h-[min(70vh,680px)] min-h-[420px] w-full shrink-0 overscroll-contain md:h-[min(70vh,680px)] md:flex-none lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
          <MapInner
            incidents={filteredIncidents}
            onMarkerClick={handleMarkerClick}
            tileStyle={tileStyle}
          />
        </div>
      ) : (
        <div className="flex h-[min(70vh,680px)] min-h-[420px] w-full shrink-0 items-center justify-center bg-secondary/20 md:h-[min(70vh,680px)] md:flex-none lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
          <div className="flex flex-col items-center gap-2">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-sm text-muted-foreground">Cargando mapa...</p>
          </div>
        </div>
      )}

      {/* ── Legend ──────────────────────────────────────────────────── */}
      <div className="absolute bottom-3 left-3 z-[1000] hidden rounded-md border border-border bg-card/95 p-2 backdrop-blur-sm md:block">
        <p className="mb-1.5 text-[10px] font-medium text-muted-foreground">Severidad</p>
        <div className="flex flex-col gap-1">
          {SEVERITY_LEGENDS.map(({ label, color }) => (
            <div key={label} className="flex items-center gap-1.5">
              <div className={cn("h-2 w-2 rounded-full", color)} />
              <span className="text-[10px] text-muted-foreground">{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Modales ─────────────────────────────────────────────────── */}
      <IncidentDetailModal
        isOpen={!!selectedIncident && !showDeployModal && !showBlockchainModal}
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
        onOpenDeploy={handleOpenDeploy}
      />

      <DeployModal
        open={showDeployModal}
        incident={selectedIncident}
        dbRecursos={dbRecursos}
        resourceGroups={resourceGroups}
        selectedCounts={selectedCounts}
        deployingResources={deployingResources}
        deploySuccess={deploySuccess}
        onClose={handleCloseDeploy}
        onDeploy={handleConfirmDeploymentTransition}
        onAdjustCount={adjustCount}
      />

      <Dialog open={showBlockchainModal} onOpenChange={handleCloseConfirmDispatch}>
        <DialogContent className="max-w-md p-0 bg-transparent border-none z-[9999]">
          <DialogTitle className="sr-only">Confirmar despacho de recursos</DialogTitle>
          {selectedIncident && (
            <IncidentDispatchCard
              incident={{
                id: selectedIncident.id,
                tipo: selectedIncident.type,
                severidad: selectedIncident.severity as "critical" | "high" | "medium" | "low",
                ubicacion: selectedIncident.location,
                afectados: selectedIncident.affectedPeople,
                timestamp: selectedIncident.timestamp ? new Date(selectedIncident.timestamp).toISOString() : new Date().toISOString(),
                arkivKey: selectedIncident.arkiv_key,
              }}
              selectedCounts={selectedCounts}
              onConfirmDispatch={handleDeployResources}
              onDispatchSuccess={() => {
                mutate("/api/incidentes?estado=activo")
                mutate("/api/incidentes?estado=atendido")
                mutate("/api/analytics")
              }}
              onDismiss={handleCloseConfirmDispatch}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
