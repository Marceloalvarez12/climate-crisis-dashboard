"use client"

import { useRef, useState, useEffect } from "react"
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from "react-leaflet"
import type { Incident } from "@/lib/types"
import { createLeafletIcon, LEAFLET_DARK_STYLES } from "./leaflet-icon"
import { HeatMapLayer } from "./heat-map-layer"

const MAP_CENTER: [number, number] = [10, -40]

export type TileStyle = "satellite" | "street" | "topo"

interface TileConfig {
  id: TileStyle
  label: string
  url: string
  attribution: string
  filter?: string
  maxZoom?: number
  fallbackUrl?: string
  fallbackAttribution?: string
  fallbackFilter?: string
}

const TILE_CONFIGS: Record<TileStyle, TileConfig> = {
  satellite: {
    id: "satellite",
    label: "Satélite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles © Esri — Source: Esri, USGS, NOAA",
    filter: "brightness(0.55) contrast(1.15) saturate(0.7) hue-rotate(190deg)",
    maxZoom: 19,
  },
  street: {
      id: "street",
      label: "Oscuro",
      // Esri Dark Gray Canvas + filtro CSS para bajar el gris a un negro
      // táctico: mantiene calles y etiquetas visibles pero destaca los
      // pines de incidentes. Equivalente dark-matter sin watermark.
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      attribution: "Tiles © Esri — Esri, GARMIN, FAO, NOAA, USGS",
      filter: "brightness(0.6) contrast(1.1) saturate(0.9)",
      maxZoom: 16,
    },
  topo: {
    id: "topo",
    label: "Topográfico",
    url: "https://a.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "© OpenTopoMap (CC BY-SA 3.0) · OpenStreetMap",
    maxZoom: 17,
    fallbackUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    fallbackAttribution: "Tiles © Esri",
  },
}

const TILE_ERROR_THRESHOLD = 8

interface MapInnerProps {
  incidents: Incident[]
  onMarkerClick: (incident: Incident) => void
  tileStyle?: TileStyle
  focusedIncidentId?: string
}

// Evita que un click en el mapa haga saltar el scroll de la página.
// react-leaflet v5 no acepta `eventHandlers` en MapContainer — hay que
// usar useMapEvents dentro de un hijo del mapa.
function ScrollGuard() {
  useMapEvents({
    click: (event) => {
      const scrollY = window.scrollY
      requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: "instant" }))
      event.originalEvent.preventDefault()
    },
  })
  return null
}

function FocusIncident({ coordinates }: { coordinates?: { lat: number; lng: number } }) {
  const map = useMap()
  const lat = coordinates?.lat
  const lng = coordinates?.lng

  useEffect(() => {
    if (lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng)) map.flyTo([lat, lng], 15)
  }, [map, lat, lng])

  return null
}

export function MapInner({ incidents, onMarkerClick, tileStyle = "street", focusedIncidentId }: MapInnerProps) {
  const config = TILE_CONFIGS[tileStyle]
  const [activeUrl, setActiveUrl] = useState(config.url)
  const [activeAttribution, setActiveAttribution] = useState(config.attribution)
  const [activeFilter, setActiveFilter] = useState(config.filter)
  const [usesFallback, setUsesFallback] = useState(false)
  const errorCountRef = useRef(0)

  useEffect(() => {
    errorCountRef.current = 0
    setUsesFallback(false)
    setActiveUrl(config.url)
    setActiveAttribution(config.attribution)
    setActiveFilter(config.filter)
  }, [tileStyle, config.url, config.attribution, config.filter])

  const containerStyle = `${LEAFLET_DARK_STYLES}
    ${activeFilter ? `.leaflet-tile-pane { filter: ${activeFilter}; }` : ""}
    .incident-map-popup .leaflet-popup-content-wrapper,
    .incident-map-popup .leaflet-popup-tip {
      background: #080b0d;
      border: 1px solid #293137;
      color: #e5e7eb;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }
    .incident-map-popup .leaflet-popup-content { margin: 12px 14px; min-width: 190px; }
    .incident-popup-content { display: flex; flex-direction: column; gap: 5px; font: 12px/1.35 Inter, sans-serif; }
    .incident-popup-content strong { color: #f8fafc; font-size: 13px; }
    .incident-popup-content span { color: #a7b0b7; }
    .incident-popup-content span:nth-child(2) { color: #ff334a; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; }`

  const handleTileError = () => {
    errorCountRef.current += 1
    if (errorCountRef.current >= TILE_ERROR_THRESHOLD && !usesFallback && config.fallbackUrl) {
      console.warn("[Map] Tile provider failing — switching to fallback silently")
      setUsesFallback(true)
      setActiveUrl(config.fallbackUrl)
      setActiveAttribution(config.fallbackAttribution || config.attribution)
      setActiveFilter(config.fallbackFilter)
    }
  }

  return (
    <>
      <style>{containerStyle}</style>
      <MapContainer
        key={`crisis-map-${tileStyle}-${usesFallback ? "fb" : "primary"}`}
        center={MAP_CENTER}
        zoom={3}
        minZoom={2}
        scrollWheelZoom
        preferCanvas={false}
        style={{ height: "100%", width: "100%" }}
      >
        <ScrollGuard />
        {focusedIncidentId && <FocusIncident coordinates={incidents.find((i) => i.id === focusedIncidentId)?.coordinates} />}
        <TileLayer
          key={`${tileStyle}-single`}
          attribution={activeAttribution}
          url={activeUrl}
          maxZoom={config.maxZoom ?? 19}
          eventHandlers={{ tileerror: handleTileError }}
        />
        {/* Heatmap layer — concentra incidentes cercanos en clusters visuales */}
        <HeatMapLayer incidents={incidents} onHotspotClick={(ids) => {
          const inc = incidents.find((i) => ids.includes(i.id))
          if (inc) onMarkerClick(inc)
        }} />
        {incidents.map((incident) => {
          const icon = createLeafletIcon(incident.severity, incident.type, incident.source, incident.affectedPeople)
          if (!icon) return null
          if (!Number.isFinite(incident.coordinates?.lat) || !Number.isFinite(incident.coordinates?.lng)) {
            console.warn("[Map] incident sin coords válidas:", incident.id, incident.coordinates)
            return null
          }
          return (
            <Marker
              key={`${incident.id}-${incident.coordinates.lat}-${incident.coordinates.lng}`}
              position={[incident.coordinates.lat, incident.coordinates.lng]}
              icon={icon}
              eventHandlers={{
                click: () => onMarkerClick(incident),
                mouseover: (event) => event.target.openPopup(),
                mouseout: (event) => event.target.closePopup(),
              }}
            >
              <Popup className="incident-map-popup" closeButton={false} autoPan={false}>
                <div className="incident-popup-content">
                  <strong>{incident.location || "Ubicación no disponible"}</strong>
                  <span>{incident.type.toUpperCase()} · {incident.severity.toUpperCase()}</span>
                  <span>Reportado por: {incident.source === "citizen" ? "Ciudadano" : incident.source === "social" ? "Agente IA / Redes sociales" : incident.source === "sensor" ? "Sensor" : "Cámara"}</span>
                  {incident.sourceDetails.username && <span>Usuario: {incident.sourceDetails.username}</span>}
                  {incident.sourceDetails.platform && <span>Canal: {incident.sourceDetails.platform}</span>}
                  {incident.sourceDetails.hashtag && (
                    <span>Disparado por: {incident.sourceDetails.hashtag}{(incident.sourceDetails.reports_count ?? 1) > 1 ? ` · ${incident.sourceDetails.reports_count} reportes` : ""}</span>
                  )}
                  <span>{incident.affectedPeople > 0 ? `Afectados: ${incident.affectedPeople.toLocaleString("es-AR")}` : "Sin evacuados reportados"}</span>
                  <span>{incident.timestamp.toLocaleString("es-AR")}</span>
                </div>
              </Popup>
            </Marker>
          )
        })}
      </MapContainer>
    </>
  )
}

export { TILE_CONFIGS }
