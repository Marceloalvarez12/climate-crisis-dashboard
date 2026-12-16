import { z } from "zod"

export type EnsoSensorKind = "index" | "buoy" | "marine" | "basin"
export type EnsoLevel = "extreme" | "high" | "moderate" | "normal"

export interface EnsoMetrics {
  sstC?: number
  sstAnomalyC?: number
  waveHeightM?: number
  airTempC?: number
  windKmh?: number
  pressureHpa?: number
  rain24hMm?: number
  riverDischargeM3s?: number
  riverMeanM3s?: number
  areaPopulation?: number
}

export interface EnsoSensor {
  id: string
  name: string
  country: string
  region: string
  kind: EnsoSensorKind
  lat: number
  lng: number
  level: EnsoLevel
  source: string
  sourceUrl: string
  observedAt: string
  summary: string
  metrics: EnsoMetrics
}

export interface EnsoRegionIndex {
  id: string
  name: string
  sstC: number
  anomalyC: number
  level: EnsoLevel
}

export interface EnsoSnapshot {
  updatedAt: string
  cpcWeek: string | null
  indices: EnsoRegionIndex[]
  sensors: EnsoSensor[]
  sourcesAvailable: string[]
}

const CPC_URL = "https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for"
const CPC_PAGE = "https://www.cpc.ncep.noaa.gov/data/indices/"
const NDBC_URL = "https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt"
const OPEN_METEO_MARINE_DOCS = "https://open-meteo.com/en/docs/marine-weather-api"
const OPEN_METEO_FLOOD_DOCS = "https://open-meteo.com/en/docs/flood-api"

const MONTHS: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
  JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12",
}

const CPC_REGIONS = [
  { id: "nino12", name: "Niño 1+2 · Pacífico Costero", country: "Perú / Ecuador", region: "Pacífico Oriental (0-10°S, 90-80°O)", lat: -5.0, lng: -85.0 },
  { id: "nino3", name: "Niño 3 · Pacífico Oriental", country: "Pacífico Ecuatorial", region: "5°N-5°S, 150-90°O", lat: 0.0, lng: -120.0 },
  { id: "nino34", name: "Niño 3.4 · Índice ONI", country: "Pacífico Central", region: "5°N-5°S, 170-120°O", lat: 0.0, lng: -145.0 },
  { id: "nino4", name: "Niño 4 · Pacífico Occidental", country: "Pacífico Ecuatorial", region: "5°N-5°S, 160°E-150°O", lat: 0.0, lng: -168.0 },
] as const

const MARINE_STATIONS = [
  { id: "marine-paita", name: "Costa Piura / Paita", country: "Perú", region: "Niño 1+2", lat: -5.1, lng: -81.5 },
  { id: "marine-callao", name: "Costa Callao / Lima", country: "Perú", region: "Pacífico Sur", lat: -12.1, lng: -77.3 },
  { id: "marine-galapagos", name: "Islas Galápagos", country: "Ecuador", region: "Niño 1+2", lat: -0.9, lng: -90.5 },
  { id: "marine-guayaquil", name: "Golfo de Guayaquil", country: "Ecuador", region: "Niño 1+2", lat: -2.6, lng: -80.8 },
  { id: "marine-tumaco", name: "Costa Tumaco", country: "Colombia", region: "Pacífico Ecuatorial", lat: 1.9, lng: -79.0 },
  { id: "marine-arica", name: "Costa Arica", country: "Chile", region: "Norte Grande", lat: -18.5, lng: -70.6 },
  { id: "marine-valparaiso", name: "Costa Valparaíso", country: "Chile", region: "Pacífico Sur", lat: -33.0, lng: -71.8 },
  { id: "marine-panama", name: "Golfo de Panamá", country: "Panamá", region: "Pacífico Tropical", lat: 8.5, lng: -79.5 },
  { id: "marine-acapulco", name: "Costa Acapulco", country: "México", region: "Pacífico Mexicano", lat: 16.7, lng: -99.9 },
  { id: "marine-montevideo", name: "Río de la Plata", country: "Uruguay", region: "Atlántico Sur", lat: -35.0, lng: -56.2 },
  { id: "marine-riogrande", name: "Costa Río Grande", country: "Brasil", region: "Atlántico Sur", lat: -32.2, lng: -52.0 },
] as const

const BASIN_STATIONS = [
  { id: "basin-rosario", name: "Rosario · Río Paraná", country: "Argentina", region: "Cuenca del Plata", lat: -32.95, lng: -60.64, areaPopulation: 1700000 },
  { id: "basin-parana", name: "Resistencia · Cuenca Paraná", country: "Argentina", region: "Litoral", lat: -27.45, lng: -58.99, areaPopulation: 420000 },
  { id: "basin-piura", name: "Piura", country: "Perú", region: "Costa Norte", lat: -5.19, lng: -80.63, areaPopulation: 1300000 },
  { id: "basin-guayaquil", name: "Guayaquil · Cuenca Guayas", country: "Ecuador", region: "Costa Ecuatoriana", lat: -2.19, lng: -79.89, areaPopulation: 2700000 },
  { id: "basin-cali", name: "Cali · Vertiente Pacífico", country: "Colombia", region: "Andes / Pacífico", lat: 3.45, lng: -76.53, areaPopulation: 2300000 },
  { id: "basin-portoalegre", name: "Porto Alegre · Guaíba", country: "Brasil", region: "Sur de Brasil", lat: -30.03, lng: -51.23, areaPopulation: 4400000 },
  { id: "basin-manaos", name: "Manaos · Río Amazonas", country: "Brasil", region: "Amazonia", lat: -3.12, lng: -60.02, areaPopulation: 2100000 },
  { id: "basin-santacruz", name: "Santa Cruz de la Sierra", country: "Bolivia", region: "Oriente Boliviano", lat: -17.78, lng: -63.18, areaPopulation: 1900000 },
  { id: "basin-asuncion", name: "Asunción · Río Paraguay", country: "Paraguay", region: "Cuenca del Plata", lat: -25.26, lng: -57.58, areaPopulation: 2300000 },
  { id: "basin-montevideo", name: "Montevideo", country: "Uruguay", region: "Cuenca del Plata", lat: -34.9, lng: -56.16, areaPopulation: 1800000 },
  { id: "basin-santiago", name: "Santiago · Cuenca Maipo", country: "Chile", region: "Zona Central", lat: -33.45, lng: -70.66, areaPopulation: 6800000 },
  { id: "basin-panama", name: "Ciudad de Panamá", country: "Panamá", region: "Cuenca del Canal", lat: 8.98, lng: -79.52, areaPopulation: 1900000 },
  { id: "basin-sanjose", name: "San José", country: "Costa Rica", region: "Centroamérica", lat: 9.93, lng: -84.09, areaPopulation: 1400000 },
  { id: "basin-veracruz", name: "Veracruz", country: "México", region: "Golfo de México", lat: 19.17, lng: -96.13, areaPopulation: 900000 },
] as const

export function classifyEnsoAnomaly(anomalyC: number): EnsoLevel {
  if (anomalyC >= 2.0) return "extreme"
  if (anomalyC >= 1.0) return "high"
  if (anomalyC >= 0.5) return "moderate"
  return "normal"
}

export function classifyMarineSst(sstC: number): EnsoLevel {
  if (sstC >= 29.5) return "extreme"
  if (sstC >= 27.5) return "high"
  if (sstC >= 25.0) return "moderate"
  return "normal"
}

export function classifyBasinConditions(rain24hMm?: number, discharge?: number, meanDischarge?: number): EnsoLevel {
  const ratio = discharge !== undefined && meanDischarge !== undefined && meanDischarge > 0 ? discharge / meanDischarge : 0
  if ((rain24hMm ?? 0) >= 50 || ratio >= 1.5) return "extreme"
  if ((rain24hMm ?? 0) >= 20 || ratio >= 1.2) return "high"
  if ((rain24hMm ?? 0) >= 5 || ratio >= 1.05) return "moderate"
  return "normal"
}

function formatNum(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",")
}

function formatSigned(value: number): string {
  return `${value >= 0 ? "+" : ""}${formatNum(value, 1)}`
}

export interface ParsedCpcWeek {
  weekLabel: string
  isoDate: string
  values: Array<{ sstC: number; anomalyC: number }>
}

/**
 * Parsea la última fila de datos de NOAA CPC wksst9120.for:
 * ej. " 09DEC2026     29.0 6.4     29.9 4.8     30.2 3.6     29.9 1.4"
 * (también contempla anomalías negativas pegadas al SST como "20.6-0.1").
 */
export function parseCpcWeeklyText(text: string): ParsedCpcWeek | null {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  for (let i = lines.length - 1; i >= 0; i--) {
    const match = lines[i].match(/^(\d{2})([A-Z]{3})(\d{4})\s+(.+)$/)
    if (!match) continue
    const [, day, mon, year, rest] = match
    const monthNum = MONTHS[mon]
    if (!monthNum) continue
    const nums = rest.match(/[+-]?\d+\.\d+/g)?.map(Number)
    if (!nums || nums.length < 8 || nums.some(n => !Number.isFinite(n))) continue
    const isoDate = `${year}-${monthNum}-${day}T12:00:00.000Z`
    if (!Number.isFinite(Date.parse(isoDate))) continue
    return {
      weekLabel: `${day}/${monthNum}/${year}`,
      isoDate,
      values: [
        { sstC: nums[0], anomalyC: nums[1] },
        { sstC: nums[2], anomalyC: nums[3] },
        { sstC: nums[4], anomalyC: nums[5] },
        { sstC: nums[6], anomalyC: nums[7] },
      ],
    }
  }
  return null
}

export interface ParsedNdbcBuoy {
  stationId: string
  lat: number
  lng: number
  observedAt: string
  sstC?: number
  airTempC?: number
  windKmh?: number
  pressureHpa?: number
}

/**
 * Extrae boyas físicas reales activas en el Pacífico sudoriental / Sudamérica
 * desde NOAA NDBC latest_obs.txt (sin inventar lecturas faltantes).
 */
export function parseNdbcSouthBuoys(text: string): ParsedNdbcBuoy[] {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length < 3) return []
  const header = lines[0].replace(/^#/, "").trim().split(/\s+/)
  const idx = {
    lat: header.indexOf("LAT"),
    lon: header.indexOf("LON"),
    y: header.indexOf("YYYY"),
    m: header.indexOf("MM"),
    d: header.indexOf("DD"),
    h: header.indexOf("hh"),
    min: header.indexOf("mm"),
    wspd: header.indexOf("WSPD"),
    pres: header.indexOf("PRES"),
    atmp: header.indexOf("ATMP"),
    wtmp: header.indexOf("WTMP"),
  }
  if (idx.lat < 0 || idx.lon < 0 || idx.y < 0) return []

  const num = (cols: string[], colIdx: number) => {
    if (colIdx < 0 || colIdx >= cols.length) return undefined
    const raw = cols[colIdx]
    if (!raw || raw === "MM") return undefined
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : undefined
  }

  const buoys: ParsedNdbcBuoy[] = []
  for (const line of lines.slice(2)) {
    const cols = line.split(/\s+/)
    const stationId = cols[0]
    const lat = num(cols, idx.lat)
    const lng = num(cols, idx.lon)
    if (!stationId || lat === undefined || lng === undefined) continue
    // Zona Pacífico tropical/sudoriental y costas de Sudamérica
    if (lat < -56 || lat > 12 || lng < -125 || lng > -32) continue
    const sstC = num(cols, idx.wtmp)
    const airTempC = num(cols, idx.atmp)
    const pressureHpa = num(cols, idx.pres)
    const wspdMs = num(cols, idx.wspd)
    if (sstC === undefined && airTempC === undefined && pressureHpa === undefined) continue
    const iso = `${cols[idx.y]}-${cols[idx.m]}-${cols[idx.d]}T${cols[idx.h]}:${cols[idx.min]}:00.000Z`
    const observedAt = Number.isFinite(Date.parse(iso)) ? iso : new Date().toISOString()
    buoys.push({
      stationId,
      lat,
      lng,
      observedAt,
      sstC,
      airTempC,
      pressureHpa,
      windKmh: wspdMs !== undefined ? Math.round(wspdMs * 3.6 * 10) / 10 : undefined,
    })
  }
  return buoys
}

async function downloadText(url: string) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    next: { revalidate: 300 },
    headers: { "User-Agent": "Zntinel/1.0 (+https://climate-crisis-dashboard.vercel.app)" },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

async function downloadJson(url: string) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    next: { revalidate: 300 },
    headers: { "User-Agent": "Zntinel/1.0 (+https://climate-crisis-dashboard.vercel.app)" },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json() as Promise<unknown>
}

const MarineBatchItemSchema = z.object({
  current: z.object({
    time: z.string().optional(),
    sea_surface_temperature: z.number().nullable().optional(),
    wave_height: z.number().nullable().optional(),
  }).optional(),
})

const WeatherBatchItemSchema = z.object({
  current: z.object({
    time: z.string().optional(),
    temperature_2m: z.number().nullable().optional(),
    wind_speed_10m: z.number().nullable().optional(),
  }).optional(),
  daily: z.object({
    precipitation_sum: z.array(z.number().nullable()).optional(),
  }).optional(),
})

const FloodBatchItemSchema = z.object({
  daily: z.object({
    river_discharge: z.array(z.number().nullable()).optional(),
    river_discharge_mean: z.array(z.number().nullable()).optional(),
  }).optional(),
})

async function loadCpcIndices() {
  const text = await downloadText(CPC_URL)
  const parsed = parseCpcWeeklyText(text)
  if (!parsed) throw new Error("NOAA CPC sin datos válidos")
  const indices: EnsoRegionIndex[] = []
  const sensors: EnsoSensor[] = []

  CPC_REGIONS.forEach((region, idx) => {
    const val = parsed.values[idx]
    const level = classifyEnsoAnomaly(val.anomalyC)
    indices.push({ id: region.id, name: region.name.split(" · ")[0], sstC: val.sstC, anomalyC: val.anomalyC, level })
    sensors.push({
      id: `cpc-${region.id}`,
      name: region.name,
      country: region.country,
      region: region.region,
      kind: "index",
      lat: region.lat,
      lng: region.lng,
      level,
      source: "NOAA CPC (ENSO semanal)",
      sourceUrl: CPC_PAGE,
      observedAt: parsed.isoDate,
      summary: `Mar ${formatNum(val.sstC)} °C · Anomalía ${formatSigned(val.anomalyC)} °C (semana ${parsed.weekLabel})`,
      metrics: { sstC: val.sstC, sstAnomalyC: val.anomalyC },
    })
  })

  return { cpcWeek: parsed.weekLabel, indices, sensors }
}

async function loadNdbcBuoys(): Promise<EnsoSensor[]> {
  const text = await downloadText(NDBC_URL)
  const buoys = parseNdbcSouthBuoys(text)
  return buoys.map(buoy => {
    const isStratus = buoy.stationId.toUpperCase() === "32ST0"
    const name = isStratus ? "Boya NOAA / WHOI Stratus (32ST0)" : `Boya NOAA NDBC ${buoy.stationId}`
    const level: EnsoLevel = buoy.sstC !== undefined ? classifyMarineSst(buoy.sstC) : "normal"
    const parts = [
      buoy.sstC !== undefined ? `Mar ${formatNum(buoy.sstC)} °C` : null,
      buoy.pressureHpa !== undefined ? `${Math.round(buoy.pressureHpa)} hPa` : null,
      buoy.windKmh !== undefined ? `Viento ${formatNum(buoy.windKmh, 0)} km/h` : null,
    ].filter(Boolean)
    return {
      id: `ndbc-${buoy.stationId.toLowerCase()}`,
      name,
      country: isStratus ? "Pacífico frente a Chile / Perú" : "Pacífico / Sudamérica",
      region: "Boya oceanográfica física",
      kind: "buoy",
      lat: buoy.lat,
      lng: buoy.lng,
      level,
      source: "NOAA NDBC / WHOI",
      sourceUrl: `https://www.ndbc.noaa.gov/station_page.php?station=${encodeURIComponent(buoy.stationId.toLowerCase())}`,
      observedAt: buoy.observedAt,
      summary: parts.join(" · ") || "Lectura oceanográfica activa",
      metrics: {
        sstC: buoy.sstC,
        airTempC: buoy.airTempC,
        windKmh: buoy.windKmh,
        pressureHpa: buoy.pressureHpa,
      },
    }
  })
}

async function loadMarineStations(): Promise<EnsoSensor[]> {
  const lats = MARINE_STATIONS.map(s => s.lat).join(",")
  const lngs = MARINE_STATIONS.map(s => s.lng).join(",")
  const raw = await downloadJson(
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lats}&longitude=${lngs}&current=sea_surface_temperature,wave_height`
  )
  const items = z.array(MarineBatchItemSchema).parse(Array.isArray(raw) ? raw : [raw])
  const nowIso = new Date().toISOString()

  return MARINE_STATIONS.flatMap((station, idx) => {
    const cur = items[idx]?.current
    const sstC = typeof cur?.sea_surface_temperature === "number" ? cur.sea_surface_temperature : undefined
    const waveHeightM = typeof cur?.wave_height === "number" ? cur.wave_height : undefined
    if (sstC === undefined && waveHeightM === undefined) return []
    const observedAt = cur?.time && Number.isFinite(Date.parse(cur.time + "Z")) ? new Date(cur.time + "Z").toISOString() : nowIso
    const parts = [
      sstC !== undefined ? `Mar ${formatNum(sstC)} °C` : null,
      waveHeightM !== undefined ? `Oleaje ${formatNum(waveHeightM)} m` : null,
    ].filter(Boolean)
    return [{
      id: station.id,
      name: `${station.name} (${station.country})`,
      country: station.country,
      region: station.region,
      kind: "marine" as const,
      lat: station.lat,
      lng: station.lng,
      level: sstC !== undefined ? classifyMarineSst(sstC) : "normal",
      source: "Open-Meteo Marine (ECMWF/Copernicus)",
      sourceUrl: OPEN_METEO_MARINE_DOCS,
      observedAt,
      summary: parts.join(" · "),
      metrics: { sstC, waveHeightM },
    }]
  })
}

async function loadBasinStations(): Promise<EnsoSensor[]> {
  const lats = BASIN_STATIONS.map(s => s.lat).join(",")
  const lngs = BASIN_STATIONS.map(s => s.lng).join(",")
  const [weatherRes, floodRes] = await Promise.allSettled([
    downloadJson(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,wind_speed_10m&daily=precipitation_sum&past_days=1&forecast_days=1&timezone=UTC`),
    downloadJson(`https://flood-api.open-meteo.com/v1/flood?latitude=${lats}&longitude=${lngs}&daily=river_discharge,river_discharge_mean&forecast_days=1`),
  ])
  if (weatherRes.status !== "fulfilled" && floodRes.status !== "fulfilled") {
    throw new Error("Open-Meteo Weather/GloFAS no disponible")
  }
  const weatherItems = weatherRes.status === "fulfilled"
    ? z.array(WeatherBatchItemSchema).parse(Array.isArray(weatherRes.value) ? weatherRes.value : [weatherRes.value])
    : []
  const floodItems = floodRes.status === "fulfilled"
    ? z.array(FloodBatchItemSchema).parse(Array.isArray(floodRes.value) ? floodRes.value : [floodRes.value])
    : []
  const nowIso = new Date().toISOString()

  return BASIN_STATIONS.flatMap((station, idx) => {
    const w = weatherItems[idx]
    const f = floodItems[idx]
    const airTempC = typeof w?.current?.temperature_2m === "number" ? w.current.temperature_2m : undefined
    const windKmh = typeof w?.current?.wind_speed_10m === "number" ? w.current.wind_speed_10m : undefined
    const rainValues = (w?.daily?.precipitation_sum ?? []).filter((v): v is number => typeof v === "number")
    const rain24hMm = rainValues.length ? Math.round(Math.max(...rainValues) * 10) / 10 : undefined
    const riverDischargeM3s = typeof f?.daily?.river_discharge?.[0] === "number"
      ? Math.round(f.daily.river_discharge[0] * 10) / 10
      : undefined
    const riverMeanM3s = typeof f?.daily?.river_discharge_mean?.[0] === "number"
      ? Math.round(f.daily.river_discharge_mean[0] * 10) / 10
      : undefined

    if (airTempC === undefined && rain24hMm === undefined && riverDischargeM3s === undefined) return []
    const observedAt = w?.current?.time && Number.isFinite(Date.parse(w.current.time + "Z"))
      ? new Date(w.current.time + "Z").toISOString()
      : nowIso
    const parts = [
      rain24hMm !== undefined && rain24hMm > 0 ? `Lluvia 24h ${formatNum(rain24hMm)} mm` : null,
      riverDischargeM3s !== undefined && riverDischargeM3s >= 10 ? `Caudal ${formatNum(riverDischargeM3s, 0)} m³/s` : null,
      airTempC !== undefined ? `${formatNum(airTempC)} °C` : null,
    ].filter(Boolean)

    return [{
      id: station.id,
      name: `${station.name} (${station.country})`,
      country: station.country,
      region: station.region,
      kind: "basin" as const,
      lat: station.lat,
      lng: station.lng,
      level: classifyBasinConditions(rain24hMm, riverDischargeM3s, riverMeanM3s),
      source: "Open-Meteo Weather & GloFAS (Copernicus)",
      sourceUrl: OPEN_METEO_FLOOD_DOCS,
      observedAt,
      summary: parts.join(" · ") || "Monitoreo hidrometeorológico activo",
      metrics: { airTempC, windKmh, rain24hMm, riverDischargeM3s, riverMeanM3s, areaPopulation: station.areaPopulation },
    }]
  })
}

export async function fetchEnsoLatamSnapshot(): Promise<EnsoSnapshot> {
  const [cpc, ndbc, marine, basins] = await Promise.allSettled([
    loadCpcIndices(),
    loadNdbcBuoys(),
    loadMarineStations(),
    loadBasinStations(),
  ])

  const sourcesAvailable: string[] = []
  const sensors: EnsoSensor[] = []
  let indices: EnsoRegionIndex[] = []
  let cpcWeek: string | null = null

  if (cpc.status === "fulfilled") {
    cpcWeek = cpc.value.cpcWeek
    indices = cpc.value.indices
    sensors.push(...cpc.value.sensors)
    sourcesAvailable.push("NOAA CPC")
  }
  if (ndbc.status === "fulfilled" && ndbc.value.length > 0) {
    sensors.push(...ndbc.value)
    sourcesAvailable.push("NOAA NDBC / WHOI")
  }
  if (marine.status === "fulfilled" && marine.value.length > 0) {
    sensors.push(...marine.value)
    sourcesAvailable.push("Open-Meteo Marine")
  }
  if (basins.status === "fulfilled" && basins.value.length > 0) {
    sensors.push(...basins.value)
    sourcesAvailable.push("Open-Meteo Weather & GloFAS")
  }

  if (sensors.length === 0) {
    throw new Error("Fuentes de sensores El Niño / Latinoamérica temporalmente no disponibles")
  }

  return {
    updatedAt: new Date().toISOString(),
    cpcWeek,
    indices,
    sensors,
    sourcesAvailable,
  }
}
