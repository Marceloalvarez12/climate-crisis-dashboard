"use client"

import "leaflet/dist/leaflet.css"
import { useEffect } from "react"
import { MapContainer, TileLayer, Marker, useMapEvents } from "react-leaflet"
import L from "leaflet"
import type { Incident } from "@/lib/types"

export type Point = { lat: number; lng: number; nombre: string }
const center: [number, number] = [-26.8241, -65.2226]
const colors = { critical: "#bc1637", high: "#df5600", medium: "#e9ac00", low: "#00875d" }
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
}

function MapEvents({ point, onChange, selected }: Props) {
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
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export function LocationPickerMap(props: Props) {
  const { point, onChange, incidents, onSelect } = props
  return (
    <MapContainer center={center} zoom={13} scrollWheelZoom={!!incidents} className="isolate h-full w-full">
      <TileLayer attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <MapEvents {...props} />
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
