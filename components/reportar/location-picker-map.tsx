"use client"

import "leaflet/dist/leaflet.css"
import { useEffect } from "react"
import { MapContainer, TileLayer, Marker, useMapEvents } from "react-leaflet"
import L from "leaflet"
import type { Incident } from "@/lib/types"
import type { EnsoLevel, EnsoSensor } from "@/lib/enso-latam"

export type Point = { lat: number; lng: number; nombre: string }
export type MapViewportTarget = { key: number; lat: number; lng: number; zoom: number }

const center: [number, number] = [-26.8241, -65.2226]
const colors = { critical: "#bc1637", high: "#df5600", medium: "#e9ac00", low: "#00875d" }
const ensoColors: Record<EnsoLevel, string> = {
  extreme: "#e11d48",
  high: "#f59e0b",
  moderate: "#eab308",
  normal: "#0ea5e9",
}
const pin = L.divIcon({
  className: "",
  iconSize: [36, 44], iconAnchor: [18, 42],
  html: '<svg viewBox="0 0 36 44" style="filter:drop-shadow(0 2px 3px #0007)"><path d="M18 42Q2 26 2 18a16 16 0 0 1 32 0Q34 26 18 42" fill="#0369a1" stroke="white" stroke-width="3"/><circle cx="18" cy="18" r="6" fill="white"/></svg>',
})

interface Props {
  point: Point | null
  onChange: (value: Point) => void
  incidents?: Incident[]
  selected?: Incident
  onSelect?: (id: string) => void
  ensoSensors?: EnsoSensor[]
  selectedSensor?: EnsoSensor
  onSelectSensor?: (id: string) => void
  viewportTarget?: MapViewportTarget | null
}

function MapEvents({ point, onChange, selected, selectedSensor, viewportTarget }: Props) {
  const map = useMapEvents({
    click({ latlng }) {
      onChange({ lat: latlng.lat, lng: latlng.lng, nombre: "Punto marcado en el mapa" })
    },
  })
  const lat = point?.lat ?? selected?.coordinates.lat
  const lng = point?.lng ?? selected?.coordinates.lng
  useEffect(() => {
    if (lat != null && lng != null) map.setView([lat, lng], Math.max(map.getZoom(), 16))
  }, [lat, lng, map])
  const sensorLat = selectedSensor?.lat
  const sensorLng = selectedSensor?.lng
  useEffect(() => {
    if (sensorLat != null && sensorLng != null) map.setView([sensorLat, sensorLng], Math.max(map.getZoom(), 5))
  }, [sensorLat, sensorLng, map])
  const vpKey = viewportTarget?.key
  const vpLat = viewportTarget?.lat
  const vpLng = viewportTarget?.lng
  const vpZoom = viewportTarget?.zoom
  useEffect(() => {
    if (vpKey != null && vpLat != null && vpLng != null && vpZoom != null) {
      map.setView([vpLat, vpLng], vpZoom)
    }
  }, [vpKey, vpLat, vpLng, vpZoom, map])
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export function LocationPickerMap(props: Props) {
  const { point, onChange, incidents, onSelect, ensoSensors, selectedSensor, onSelectSensor } = props
  return (
    <MapContainer center={center} zoom={13} minZoom={2} scrollWheelZoom={!!incidents} className="isolate h-full w-full">
      <TileLayer attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <MapEvents {...props} />
      {ensoSensors?.map(sensor => {
        const isSelected = selectedSensor?.id === sensor.id
        const size = isSelected ? 22 : 17
        const margin = Math.round((40 - size) / 2)
        const ring = isSelected ? "0 0 0 3px rgba(250,204,21,0.55), 0 2px 8px #000a" : "0 1px 6px #0009"
        return (
          <Marker key={sensor.id} position={[sensor.lat, sensor.lng]} title={`${sensor.name} · ${sensor.summary}`}
            icon={L.divIcon({
              className: "",
              iconSize: [40, 40],
              html: `<div style="margin:${margin}px;width:${size}px;height:${size}px;transform:rotate(45deg);border-radius:4px;background:${ensoColors[sensor.level]};border:2.5px solid #090d14;box-shadow:${ring};display:flex;align-items:center;justify-content:center;"><div style="width:5px;height:5px;border-radius:50%;background:white;"></div></div>`,
            })}
            eventHandlers={{ click: () => onSelectSensor?.(sensor.id) }} />
        )
      })}
      {incidents?.map(i => (
        <Marker key={i.id} position={i.coordinates} title={i.location}
          icon={L.divIcon({ className: "", iconSize: [40, 40],
            html: `<div style="margin:9px;width:22px;height:22px;border-radius:50%;background:${colors[i.severity]};border:3px solid white;box-shadow:0 1px 6px #0008"></div>` })}
          eventHandlers={{ click: () => onSelect?.(i.id) }} />
      ))}
      {point && <Marker position={point} icon={pin} draggable zIndexOffset={1000}
        title="Lugar del incidente" eventHandlers={{ dragend: e => {
          const { lat, lng } = e.target.getLatLng()
          onChange({ lat, lng, nombre: "Punto marcado en el mapa" })
        } }} />}
    </MapContainer>
  )
}
