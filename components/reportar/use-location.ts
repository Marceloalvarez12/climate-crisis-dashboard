import { useRef, useState } from "react"
import { inReportArea } from "@/lib/report-area"
import type { Point } from "./location-picker-map"

export function useLocation() {
  const [point, setPoint] = useState<Point | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const sequence = useRef(0)

  function choose(value: Point | null) {
    sequence.current++
    setBusy(false)
    setMessage("")
    setPoint(value)
  }

  async function locate(address?: string) {
    choose(null)
    const id = sequence.current
    setBusy(true)
    try {
      let result: Point
      if (address) {
        const params = new URLSearchParams({ q: address, format: "jsonv2", limit: "1",
          countrycodes: "ar", viewbox: "-65.5,-26.5,-65,-27", bounded: "1" })
        const res = await fetch("https://nominatim.openstreetmap.org/search?" + params, {
          signal: AbortSignal.timeout(6000), headers: { "Accept-Language": "es" },
        })
        const [match] = await res.json()
        result = { lat: Number(match.lat), lng: Number(match.lon), nombre: match.display_name }
        if (!inReportArea(result)) throw new Error()
      } else {
        const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, enableHighAccuracy: true }))
        result = { lat: coords.latitude, lng: coords.longitude, nombre: "Ubicación del dispositivo" }
      }
      if (sequence.current !== id) return
      if (!inReportArea(result)) {
        setBusy(false)
        setMessage("Tu ubicación está fuera de cobertura. Marcá el lugar del incidente en Tucumán.")
        return
      }
      choose(result)
    } catch {
      if (sequence.current !== id) return
      setBusy(false)
      setMessage(address ? "No encontramos esa dirección. Marcá el lugar en el mapa." :
        "No pudimos obtener tu ubicación. Tocá el mapa para marcar el lugar.")
    }
  }

  const outside = !!point && !inReportArea(point)
  return { point, choose, locate, busy, outside,
    message: outside ? "Fuera de cobertura. Elegí un punto en San Miguel de Tucumán o alrededores." : message }
}
