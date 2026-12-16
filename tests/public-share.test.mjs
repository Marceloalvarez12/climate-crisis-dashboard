import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { Buffer } from "node:buffer"
import { URL } from "node:url"
import { test } from "node:test"
import ts from "typescript"

const tsModuleUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  ).toString("base64")}`

const typesUrl = tsModuleUrl(readFileSync(new URL("../lib/types.ts", import.meta.url), "utf8"))
const publicIncidentSource = readFileSync(
  new URL("../lib/public-incident.ts", import.meta.url),
  "utf8",
).replace('"./types"', JSON.stringify(typesUrl))

const {
  toPublicShareIncident,
  buildIncidentShareText,
  buildWhatsAppShareUrl,
  buildXShareUrl,
  buildEmbedMapUrl,
  buildMapEmbedSnippet,
} = await import(tsModuleUrl(publicIncidentSource))

test("toPublicShareIncident protects citizen privacy (no exact address, contact, or exact coordinates)", () => {
  const citizenRow = {
    id: "12345678-1234-4234-8234-123456789012",
    tipo: "flood",
    severidad: "critical",
    ubicacion: "Calle Privada 1234 Piso 3B, Barrio Sur",
    latitud: -26.834912,
    longitud: -65.207843,
    personas_afectadas: 14,
    fuente: "citizen",
    estado: "activo",
    fuente_detalles: {
      contacto: "vecino.privado@correo.test",
      descripcion: "Entró agua a mi casa en el 3B",
      zk_proof: { pi_a: ["secret"] },
    },
    created_at: "2026-12-16T15:00:00.000Z",
    updated_at: "2026-12-16T15:00:00.000Z",
  }

  const sanitized = toPublicShareIncident(citizenRow)
  assert.ok(sanitized)
  assert.equal(sanitized.ubicacion, "Reporte ciudadano · zona aproximada")
  assert.equal(sanitized.latitud, -26.83)
  assert.equal(sanitized.longitud, -65.21)
  assert.equal(sanitized.personasAfectadas, 14)
  assert.equal(sanitized.resumen, undefined)

  const serialized = JSON.stringify(sanitized)
  assert.equal(serialized.includes("Calle Privada"), false)
  assert.equal(serialized.includes("vecino.privado"), false)
  assert.equal(serialized.includes("pi_a"), false)

  const shareText = buildIncidentShareText({
    tipo: sanitized.tipo,
    severidad: sanitized.severidad,
    ubicacion: sanitized.ubicacion,
    personasAfectadas: sanitized.personasAfectadas,
  })
  assert.equal(shareText.includes("Calle Privada"), false)
  assert.match(shareText, /Inundación \(Crítica\)/)
  assert.match(shareText, /14 personas afectadas/)
})

test("toPublicShareIncident preserves official verified alert metadata and rejects non-report rows", () => {
  const officialRow = {
    id: "abcdef12-1234-4234-8234-123456789012",
    tipo: "flood",
    severidad: "critical",
    ubicacion: "Provincia del Guayas — Guayaquil y Daule (Ecuador)",
    latitud: -2.17099,
    longitud: -79.92235,
    personas_afectadas: 245000,
    fuente: "social",
    estado: "activo",
    fuente_detalles: {
      validated: true,
      official_feed: true,
      ai_analysis: { summary: "Inundaciones severas por lluvias asociadas a El Niño costero." },
    },
    created_at: "2026-12-16T12:00:00.000Z",
    updated_at: "2026-12-16T12:00:00.000Z",
  }

  const official = toPublicShareIncident(officialRow)
  assert.ok(official)
  assert.equal(official.fuenteLabel, "Fuente oficial verificada")
  assert.equal(official.pendienteValidacion, false)
  assert.equal(official.ubicacion, "Provincia del Guayas — Guayaquil y Daule (Ecuador)")
  assert.equal(official.personasAfectadas, 245000)
  assert.match(official.resumen ?? "", /El Niño costero/)

  assert.equal(
    toPublicShareIncident({ ...officialRow, fuente_detalles: { simulated: true } }),
    null,
  )
  assert.equal(
    toPublicShareIncident({ ...officialRow, fuente: "sensor", fuente_detalles: { source_api: "usgs" } }),
    null,
  )
})

test("WhatsApp, X and iframe embed builders produce valid encoded URLs and HTML", () => {
  const text = "Alerta en Zntinel: Inundación (Crítica) — Clorinda"
  const targetUrl = "https://climate-crisis-dashboard.vercel.app/seguimiento/123"

  const wa = buildWhatsAppShareUrl(text, targetUrl)
  assert.ok(wa.startsWith("https://wa.me/?text="))
  assert.ok(decodeURIComponent(wa).includes(targetUrl))

  const x = buildXShareUrl(text, targetUrl)
  const parsedX = new URL(x)
  assert.equal(parsedX.origin, "https://x.com")
  assert.equal(parsedX.pathname, "/intent/tweet")
  assert.equal(parsedX.searchParams.get("url"), targetUrl)
  assert.equal(parsedX.searchParams.get("text"), text)

  const embedUrl = buildEmbedMapUrl({
    baseUrl: "https://climate-crisis-dashboard.vercel.app/",
    enso: true,
    tipo: "flood",
    window: "30d",
    lat: -26.8241,
    lng: -65.2226,
    zoom: 10,
  })
  assert.equal(
    embedUrl,
    "https://climate-crisis-dashboard.vercel.app/mapa?embed=1&capa=enso&tipo=flood&window=30d&lat=-26.8241&lng=-65.2226&zoom=10",
  )

  const snippet = buildMapEmbedSnippet({
    baseUrl: "https://climate-crisis-dashboard.vercel.app",
    enso: true,
  })
  assert.match(snippet, /^<iframe src="https:\/\/climate-crisis-dashboard\.vercel\.app\/mapa\?embed=1&capa=enso"/)
  assert.match(snippet, /<\/iframe>$/)
})
