import { fetchEnsoLatamSnapshot } from "@/lib/enso-latam"

export const dynamic = "force-dynamic"

/**
 * GET /api/public/enso
 *
 * Telemetría pública de solo lectura sobre El Niño (NOAA CPC + boya NOAA/WHOI)
 * y estaciones costeras / cuencas de Latinoamérica (Open-Meteo Marine, Weather y GloFAS).
 * No escribe en Neon ni dispara despachos operativos.
 */
export async function GET() {
  try {
    const snapshot = await fetchEnsoLatamSnapshot()
    return Response.json(snapshot, {
      headers: { "Cache-Control": "public, max-age=180, s-maxage=300" },
    })
  } catch {
    return Response.json({ error: "Sensores de El Niño y Latinoamérica no disponibles" }, { status: 503 })
  }
}
