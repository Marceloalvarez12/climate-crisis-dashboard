export const feeds = {
  nasa: { name: "NASA EONET", color: "#ff9c30", label: "Incendios y volcanes", period: "Abiertos · 30 días" },
  usgs: { name: "USGS", color: "#ff3758", label: "Sismos M4,5+", period: "Últimos 7 días" },
  gdacs: { name: "GDACS", color: "#38bdf8", label: "Inundaciones y ciclones", period: "Últimos 7 días" },
  enso: { name: "El Niño · LatAm", color: "#facc15", label: "Sensores y boyas", period: "NOAA · Copernicus" },
  local: { name: "Zntinel", color: "#34e6a2", label: "Reportes activos", period: "Red global · En vivo" },
} as const
export type Source = keyof typeof feeds
export type GlobeEvent = {
  lat: number
  lng: number
  title: string
  date: string
  url: string
  impact?: string
  affectedPeople?: number
}
export type GlobeFeed = { events: GlobeEvent[]; total?: number; updated: string }
