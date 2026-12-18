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
const publicIncidentUrl = tsModuleUrl(
  readFileSync(new URL("../lib/public-incident.ts", import.meta.url), "utf8").replace(
    '"./types"',
    JSON.stringify(typesUrl),
  ),
)
const regionsSource = readFileSync(new URL("../lib/regions.ts", import.meta.url), "utf8").replace(
  '"./public-incident"',
  JSON.stringify(publicIncidentUrl),
)

const {
  haversineKm,
  meetsMinimumSeverity,
  getRegionBySlug,
  matchesRegion,
  isPrivateOrReservedIp,
  isSafeWebhookUrlFormat,
  buildRssFeedXml,
} = await import(tsModuleUrl(regionsSource))

test("haversineKm and regional corridors match real Latin American basins accurately", () => {
  // San Miguel de Tucumán -> Monteros (~47 km)
  const distTucMonteros = haversineKm(-26.8241, -65.2226, -27.167, -65.498)
  assert.ok(distTucMonteros > 40 && distTucMonteros < 60)

  const cuencaPlata = getRegionBySlug("cono-sur-cuenca-plata")
  assert.equal(matchesRegion(-26.8241, -65.2226, cuencaPlata), true) // Tucumán
  assert.equal(matchesRegion(-25.2914, -57.7185, cuencaPlata), true) // Clorinda
  assert.equal(matchesRegion(-2.1709, -79.9223, cuencaPlata), false) // Guayaquil

  const guayas = getRegionBySlug("pacifico-ecuador-guayas")
  assert.equal(matchesRegion(-2.1709, -79.9223, guayas), true)

  const peruNorte = getRegionBySlug("costa-norte-peru")
  assert.equal(matchesRegion(-5.1945, -80.6328, peruNorte), true) // Piura

  assert.equal(meetsMinimumSeverity("critical", "high"), true)
  assert.equal(meetsMinimumSeverity("high", "high"), true)
  assert.equal(meetsMinimumSeverity("medium", "high"), false)
})

test("SSRF guards block private IPs, cloud metadata, loopback, non-HTTPS, and internal hostnames", () => {
  for (const blockedIp of [
    "127.0.0.1",
    "10.0.0.5",
    "192.168.1.1",
    "172.16.0.1",
    "172.31.255.255",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
  ]) {
    assert.equal(isPrivateOrReservedIp(blockedIp), true, blockedIp)
  }

  for (const publicIp of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"]) {
    assert.equal(isPrivateOrReservedIp(publicIp), false, publicIp)
  }

  for (const unsafeUrl of [
    "http://hooks.slack.com/services/123",
    "https://localhost/webhook",
    "https://api.internal/hook",
    "https://169.254.169.254/latest/meta-data",
    "https://127.0.0.1/hook",
    "https://user:pass@hooks.slack.com/services/123",
    "https://hooks.slack.com:8443/services/123",
    "https://[::1]/hook",
  ]) {
    assert.equal(isSafeWebhookUrlFormat(unsafeUrl), false, unsafeUrl)
  }

  assert.equal(isSafeWebhookUrlFormat("https://hooks.slack.com/services/T00/B00/XXX"), true)
  assert.equal(isSafeWebhookUrlFormat("https://discord.com/api/webhooks/123/abc"), true)
})

test("buildRssFeedXml generates valid RSS 2.0 + GeoRSS and escapes XML entities", () => {
  const xml = buildRssFeedXml({
    title: "Zntinel · Cuenca <Sur> & Norte",
    description: "Alertas activas",
    feedUrl: "https://climate-crisis-dashboard.vercel.app/api/public/feed?region=global",
    items: [
      {
        id: "12345678-1234-4234-8234-123456789012",
        tipo: "flood",
        tipoLabel: "Inundación",
        severidad: "critical",
        severidadLabel: "Crítica",
        ubicacion: 'Río Salí & Ruta 38 "Corte"',
        latitud: -26.82,
        longitud: -65.22,
        personasAfectadas: 3000,
        fuente: "social",
        fuenteLabel: "Fuente oficial verificada",
        pendienteValidacion: false,
        estado: "activo",
        resumen: "Crecida <severa>",
        createdAt: "2026-12-17T12:00:00.000Z",
      },
    ],
  })

  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/)
  assert.match(xml, /Cuenca &lt;Sur&gt; &amp; Norte/)
  assert.match(xml, /Río Salí &amp; Ruta 38 &quot;Corte&quot;/)
  assert.match(xml, /Crecida &lt;severa&gt;/)
  assert.match(xml, /<georss:point>-26\.82 -65\.22<\/georss:point>/)
})
