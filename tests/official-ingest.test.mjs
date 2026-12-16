import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { Buffer } from "node:buffer"
import { URL } from "node:url"
import { test } from "node:test"
import ts from "typescript"

const jsModuleUrl = (code) =>
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`

const tsModuleUrl = (source) =>
  jsModuleUrl(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  )

globalThis.__ingestTestState = {
  rows: new Map(),
  events: [],
  canCreate: true,
  config: undefined,
}

const dbStub = jsModuleUrl(`
  export async function getDb() {
    const state = globalThis.__ingestTestState
    return {
      async findIncidentByPostId(postId) {
        return state.rows.get(postId) ?? null
      },
      async insertIncident(row) {
        const postId = row.fuente_detalles.post_id
        const saved = { id: "id-" + postId, ...row }
        state.rows.set(postId, saved)
        return saved
      },
      async updateIncident(id, patch) {
        for (const [k, v] of state.rows.entries()) {
          if (v.id === id) {
            const updated = { ...v, ...patch }
            state.rows.set(k, updated)
            return updated
          }
        }
        return null
      },
    }
  }
`)

const incidentServiceStub = jsModuleUrl(`
  export const IncidentService = {
    async canCreateMore() {
      return globalThis.__ingestTestState.canCreate
    }
  }
`)

const configServiceStub = jsModuleUrl(`
  export async function getSystemConfig() {
    return globalThis.__ingestTestState.config
  }
`)

const agentEventStub = jsModuleUrl(`
  export async function recordAgentEvent(type, message, source) {
    globalThis.__ingestTestState.events.push({ type, message, source })
  }
`)

const rawSource = readFileSync(
  new URL("../lib/services/official-ingest-service.ts", import.meta.url),
  "utf8",
)
  .replace('"saxes"', JSON.stringify(import.meta.resolve("saxes")))
  .replace('"zod"', JSON.stringify(import.meta.resolve("zod")))
  .replace('"@/lib/db"', JSON.stringify(dbStub))
  .replace('"@/lib/services/incident-service"', JSON.stringify(incidentServiceStub))
  .replace('"@/lib/services/config-service"', JSON.stringify(configServiceStub))
  .replace('"@/lib/services/agent-event-service"', JSON.stringify(agentEventStub))

const {
  parseGeoJsonCentroid,
  parseGdacsDisasters,
  parseInmetCapAlerts,
  parseNwsCapAlerts,
  isOfficialIngestEnabled,
  runOfficialIngest,
} = await import(tsModuleUrl(rawSource))

const { isNonReportIncident } = await import(
  tsModuleUrl(readFileSync(new URL("../lib/types.ts", import.meta.url), "utf8")),
)

test("parseGeoJsonCentroid computes centroids for Point, Polygon and MultiPolygon", () => {
  assert.deepEqual(parseGeoJsonCentroid({ type: "Point", coordinates: [-65.2176, -26.8083] }), {
    lat: -26.8083,
    lng: -65.2176,
  })
  assert.deepEqual(
    parseGeoJsonCentroid({
      type: "Polygon",
      coordinates: [
        [
          [-60, -20],
          [-58, -20],
          [-58, -22],
          [-60, -22],
        ],
      ],
    }),
    { lat: -21, lng: -59 },
  )
  assert.deepEqual(
    parseGeoJsonCentroid({
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [-70, -10],
            [-68, -10],
            [-68, -12],
            [-70, -12],
          ],
        ],
      ],
    }),
    { lat: -11, lng: -69 },
  )
  assert.equal(parseGeoJsonCentroid({ type: "Point", coordinates: [500, 99] }), null)
  assert.equal(parseGeoJsonCentroid(null), null)
})

test("parseGdacsDisasters extracts active high-impact alerts and ignores non-current or minor events", () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?>
  <rss version="2.0" xmlns:gdacs="http://www.gdacs.org" xmlns:geo="http://www.w3.org/2003/01/geo/wgs84_pos#">
    <channel>
      <item>
        <title>Flood in Peru</title>
        <description>Severe river flooding in Piura basin</description>
        <pubDate>Tue, 15 Dec 2026 12:00:00 GMT</pubDate>
        <geo:lat>-5.1945</geo:lat>
        <geo:long>-80.6328</geo:long>
        <gdacs:eventtype>FL</gdacs:eventtype>
        <gdacs:eventid>1105001</gdacs:eventid>
        <gdacs:alertlevel>Orange</gdacs:alertlevel>
        <gdacs:iscurrent>true</gdacs:iscurrent>
        <gdacs:country>Peru</gdacs:country>
        <gdacs:population unit="Pop75" value="18500">18,500 people affected</gdacs:population>
      </item>
      <item>
        <title>Minor quake offshore</title>
        <geo:lat>-30.0</geo:lat>
        <geo:long>-170.0</geo:long>
        <gdacs:eventtype>EQ</gdacs:eventtype>
        <gdacs:eventid>1105002</gdacs:eventid>
        <gdacs:alertlevel>Green</gdacs:alertlevel>
        <gdacs:iscurrent>true</gdacs:iscurrent>
        <gdacs:population unit="Pop100" value="0">0</gdacs:population>
      </item>
      <item>
        <title>Closed past cyclone</title>
        <geo:lat>14.2</geo:lat>
        <geo:long>121.5</geo:long>
        <gdacs:eventtype>TC</gdacs:eventtype>
        <gdacs:eventid>1105003</gdacs:eventid>
        <gdacs:alertlevel>Red</gdacs:alertlevel>
        <gdacs:iscurrent>false</gdacs:iscurrent>
      </item>
    </channel>
  </rss>`

  const alerts = parseGdacsDisasters(xml)
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].postId, "gdacs-fl-1105001")
  assert.equal(alerts[0].tipo, "flood")
  assert.equal(alerts[0].severidad, "high")
  assert.equal(alerts[0].personasAfectadas, 18500)
  assert.match(alerts[0].ubicacion, /Peru/)
})

test("parseInmetCapAlerts and parseNwsCapAlerts extract official severe polygon alerts", () => {
  const inmet = parseInmetCapAlerts({
    hoje: [
      {
        id: 991,
        id_aviso: 5001,
        descricao: "Chuvas Intensas",
        severidade: "Grande Perigo",
        estados: "Paraná, Santa Catarina",
        data_inicio: "2026-12-16T09:00:00Z",
        riscos: ["Grande risco de alagamentos e transbordamentos de rios."],
        instrucoes: ["Evite enfrentar o mau tempo."],
        poligono: JSON.stringify({
          type: "Polygon",
          coordinates: [[[-50, -25], [-49, -25], [-49, -26], [-50, -26]]],
        }),
      },
      {
        id: 992,
        descricao: "Chuvas Intensas",
        severidade: "Perigo Potencial",
        poligono: JSON.stringify({ type: "Point", coordinates: [-48, -24] }),
      },
    ],
  })
  assert.equal(inmet.length, 1)
  assert.equal(inmet[0].postId, "inmet-cap-5001")
  assert.equal(inmet[0].tipo, "flood")
  assert.equal(inmet[0].severidad, "critical")
  assert.equal(inmet[0].latitud, -25.5)

  const nws = parseNwsCapAlerts({
    features: [
      {
        geometry: {
          type: "Polygon",
          coordinates: [[[-95, 29], [-94, 29], [-94, 30], [-95, 30]]],
        },
        properties: {
          id: "urn:oid:2.49.0.1.840.0.abc123",
          event: "Flash Flood Warning",
          severity: "Extreme",
          areaDesc: "Harris, TX; Galveston, TX",
          headline: "Flash Flood Warning issued December 16",
          sent: "2026-12-16T11:00:00Z",
        },
      },
      {
        geometry: null,
        properties: {
          id: "no-geom",
          event: "Flood Warning",
          severity: "Severe",
        },
      },
    ],
  })
  assert.equal(nws.length, 1)
  assert.equal(nws[0].tipo, "flood")
  assert.equal(nws[0].severidad, "critical")
  assert.equal(nws[0].latitud, 29.5)
})

test("runOfficialIngest deduplicates idempotently, escalates active alerts and never reopens attended incidents", async () => {
  const state = globalThis.__ingestTestState
  state.rows.clear()
  state.events = []
  state.canCreate = true
  state.config = undefined

  assert.equal(await isOfficialIngestEnabled(), true)
  state.config = { enabled: false }
  assert.equal(await isOfficialIngestEnabled(), false)
  state.config = { enabled: true }

  let popValue = "5000"
  let alertLevel = "Green"
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.includes("gdacs.org")) {
      return new globalThis.Response(
        `<?xml version="1.0"?><rss version="2.0" xmlns:gdacs="http://www.gdacs.org" xmlns:geo="http://www.w3.org/2003/01/geo/wgs84_pos#"><channel>
          <item>
            <title>Flood Colombia</title>
            <geo:lat>4.711</geo:lat><geo:long>-74.072</geo:long>
            <gdacs:eventtype>FL</gdacs:eventtype><gdacs:eventid>9001</gdacs:eventid>
            <gdacs:alertlevel>${alertLevel}</gdacs:alertlevel><gdacs:iscurrent>true</gdacs:iscurrent>
            <gdacs:country>Colombia</gdacs:country>
            <gdacs:population value="${popValue}">${popValue}</gdacs:population>
          </item>
          <item>
            <title>Cyclone Attended</title>
            <geo:lat>18.5</geo:lat><geo:long>-69.9</geo:long>
            <gdacs:eventtype>TC</gdacs:eventtype><gdacs:eventid>9002</gdacs:eventid>
            <gdacs:alertlevel>Orange</gdacs:alertlevel><gdacs:iscurrent>true</gdacs:iscurrent>
            <gdacs:country>Dominican Republic</gdacs:country>
          </item>
        </channel></rss>`,
        { status: 200 },
      )
    }
    return new globalThis.Response(JSON.stringify({ hoje: [], features: [] }), { status: 200 })
  }

  try {
    const first = await runOfficialIngest()
    assert.equal(first.created, 2)
    assert.equal(first.updated, 0)
    assert.equal(state.events.length, 1)

    const saved = state.rows.get("gdacs-fl-9001")
    assert.ok(saved)
    assert.equal(isNonReportIncident(saved), false)
    assert.equal(saved.severidad, "medium")
    assert.equal(saved.personas_afectadas, 5000)

    // Operator resolves gdacs-tc-9002 -> must never be reopened by cron
    state.rows.get("gdacs-tc-9002").estado = "atendido"

    const second = await runOfficialIngest()
    assert.equal(second.created, 0)
    assert.equal(second.unchanged, 1)
    assert.equal(second.alreadyAttended, 1)
    assert.equal(state.rows.get("gdacs-tc-9002").estado, "atendido")

    // Escalation from Green/5,000 to Red/120,000 updates severity & affected count
    popValue = "120000"
    alertLevel = "Red"
    const third = await runOfficialIngest()
    assert.equal(third.created, 0)
    assert.equal(third.updated, 1)
    assert.equal(state.rows.get("gdacs-fl-9001").severidad, "critical")
    assert.equal(state.rows.get("gdacs-fl-9001").personas_afectadas, 120000)
  } finally {
    globalThis.fetch = originalFetch
  }
})
