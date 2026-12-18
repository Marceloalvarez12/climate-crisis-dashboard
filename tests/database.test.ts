import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { readFile, readdir } from "node:fs/promises"
import { randomBytes } from "node:crypto"
import { PGlite } from "@electric-sql/pglite"
import { PGLiteSocketServer } from "@electric-sql/pglite-socket"
import { getPool } from "../lib/postgres"
import { neonDb as db } from "../lib/db-neon"
import { createAccount } from "../lib/accounts"
import { getAuth } from "../lib/auth-server"

let postgres: PGlite, server: PGLiteSocketServer
let adminId: string, operatorId: string
before(async () => {
  postgres = await PGlite.create()
  const migDir = new URL("../migrations/", import.meta.url)
  for (const file of (await readdir(migDir)).filter(f => f.endsWith(".sql")).sort()) {
    await postgres.exec(await readFile(new URL(file, migDir), "utf8"))
  }
  server = new PGLiteSocketServer({ db: postgres, port: 3342, host: "127.0.0.1", maxConnections: 5 })
  await server.start()
  process.env.DATABASE_URL = `postgresql://postgres:postgres@${server.getServerConn()}/postgres`
  process.env.APP_URL = "http://localhost:3000"
  process.env.BETTER_AUTH_SECRET = randomBytes(48).toString("base64url")
  adminId = (await createAccount({ nombre: "Admin Test", email: "admin@example.test", password: "test-password-local" }, "admin")).id
  operatorId = (await db.createOperator({ nombre: "Operator Test", email: "operator@example.test", password: "test-password-local" })).id
})
after(async () => { await getPool().end(); await server?.stop(); await postgres?.close() })

test("PostgreSQL persists JSON, parameterized searches and guarded resource dispatch", async () => {
  const now = new Date().toISOString()
  const incident = await db.insertIncident({ tipo: "fire", severidad: "high", ubicacion: "Test ' OR 1=1 --", latitud: -26.8, longitud: -65.2, personas_afectadas: 2, fuente: "citizen", fuente_detalles: { related_post_ids: ["post'quoted"], ai_analysis: { arkiv_entity_key: "key'quoted" } }, estado: "activo", created_at: now, updated_at: now })
  assert.equal((await db.findIncidentByPostId("post'quoted"))?.id, incident.id)
  assert.equal((await db.findIncidentByArkivKey("key'quoted"))?.id, incident.id)
  assert.equal(await db.findIncidentByArkivKey("' OR 1=1 --"), null)
  assert.equal((await db.listIncidents({ estado: "activo", sinceIso: now, limit: 1 })).length, 1)
  assert.equal(typeof incident.created_at, "string")
  const resource = await db.insertResource({ tipo: "firefighter", nombre: "Unit test", estado: "available", ubicacion: "Base", incidente_id: null, cantidad: 1, cantidad_disponible: 1, updated_at: now })
  const first = await db.updateResource(resource.id, { estado: "dispatched", incidente_id: incident.id, cantidad_disponible: 0 }, { requireEstado: "available" })
  const second = await db.updateResource(resource.id, { estado: "dispatched", incidente_id: incident.id }, { requireEstado: "available" })
  assert.ok(first)
  assert.equal(second, null)
  assert.equal((await db.listIncidentResources(incident.id))[0].estado, "dispatched")
  await assert.rejects(db.deleteIncident(incident.id))
})

test("assignments replace atomically and reject missing resources without losing assignments", async () => {
  const resource = (await db.listResources())[0]
  await db.replaceAssignments(adminId, operatorId, [resource.id])
  await assert.rejects(db.replaceAssignments(adminId, operatorId, ["missing"]))
  assert.deepEqual(await db.getAssignments(operatorId), [resource.id])
  await assert.rejects(db.replaceAssignments(operatorId, operatorId, []))
  const audit = await getPool().query("SELECT * FROM auditoria_admin WHERE accion='assign_resources'")
  assert.equal(audit.rowCount, 1)
  assert.equal(audit.rows[0].admin_id, adminId)
})

test("Better Auth signs in real hashed accounts, validates cookies and disables public signup", async () => {
  const auth = getAuth()
  const response = await auth.api.signInEmail({ body: { email: "operator@example.test", password: "test-password-local" }, asResponse: true })
  assert.equal(response.status, 200)
  const cookie = response.headers.get("set-cookie")!
  assert.match(cookie, /httponly/i)
  const headers = new Headers({ cookie: cookie.split(";")[0] })
  assert.equal((await auth.api.getSession({ headers }))?.user.id, operatorId)
  await assert.rejects(auth.api.signInEmail({ body: { email: "operator@example.test", password: "wrong-password" } }))
  await assert.rejects(auth.api.signUpEmail({ body: { name: "Intruder", email: "intruder@example.test", password: "test-password-local" } }))
  await db.updateProfile(operatorId, { status: "suspendido" })
  assert.equal(await auth.api.getSession({ headers }), null)
  await assert.rejects(auth.api.signInEmail({ body: { email: "operator@example.test", password: "test-password-local" } }))
})

test("agent logs and configuration round-trip through PostgreSQL", async () => {
  assert.deepEqual(await db.getConfig("agent_mode"), { autonomous: false })
  await db.upsertConfigs([{ clave: "confidence_threshold", valor: { value: 87 } }, { clave: "agent_mode", valor: { autonomous: false } }])
  assert.deepEqual(await db.getConfig("confidence_threshold"), { value: 87 })
  assert.equal(await db.getConfig("missing"), null)
  await db.recordAgentEvent("complete", "Test scan", "Escaneo social")
  assert.equal((await db.listAgentEvents())[0].message, "Test scan")
  assert.equal(typeof await db.lastAgentScan(), "string")
})

test("password recovery tokens are single-use and revoke existing sessions", async () => {
  const auth = getAuth()
  const signed = await auth.api.signInEmail({ body: { email: "admin@example.test", password: "test-password-local" }, asResponse: true })
  const headers = new Headers({ cookie: signed.headers.get("set-cookie")!.split(";")[0] })
  const token = randomBytes(32).toString("hex")
  await getPool().query('INSERT INTO verification(id,identifier,value,"expiresAt") VALUES($1,$2,$3,now()+interval \'1 hour\')', [randomBytes(16).toString("hex"), `reset-password:${token}`, adminId])
  await auth.api.resetPassword({ body: { token, newPassword: "new-test-password-local" } })
  assert.equal(await auth.api.getSession({ headers }), null)
  await assert.rejects(auth.api.resetPassword({ body: { token, newPassword: "another-test-password" } }))
  await assert.rejects(auth.api.signInEmail({ body: { email: "admin@example.test", password: "test-password-local" } }))
  assert.equal((await auth.api.signInEmail({ body: { email: "admin@example.test", password: "new-test-password-local" } })).user.id, adminId)
})

test("HTTP auth rejects foreign origins and rate limits direct login attempts in PostgreSQL", async () => {
  const auth = getAuth()
  const request = (origin: string) => new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin, "x-forwarded-for": "198.51.100.10" },
    body: JSON.stringify({ email: "missing@example.test", password: "invalid-password" }),
  })
  assert.equal((await auth.handler(request("https://foreign.example.test"))).status, 403)
  let status = 0
  for (let i = 0; i < 11; i++) status = (await auth.handler(request("http://localhost:3000"))).status
  assert.equal(status, 429)
  assert.ok((await getPool().query('SELECT count(*)::int AS count FROM "rateLimit"')).rows[0].count > 0)
})

test("citizen reports persist directly and expose only approximate public locations", async () => {
  const { POST } = await import("../app/api/public/reportes/route")
  const { GET } = await import("../app/api/public/incidentes/route")
  const { GET: track } = await import("../app/api/incidentes/[id]/route")
  const { NextRequest } = await import("next/server")
  const submit = (body: object) => POST(new Request("http://localhost/api/public/reportes", {
    method: "POST", body: JSON.stringify(body),
  }))
  const input = { lat: -26.8241, lng: -65.2226, tipo: "fire", ubicacion: "Dirección privada", descripcion: "Detalle privado" }
  assert.equal((await submit({ ...input, lat: 95 })).status, 400)
  assert.equal((await submit({ ...input, fuente: "sensor" })).status, 400)
  assert.equal((await submit({ ...input, lat: 40.4168, lng: -3.7038 })).status, 201)
  const response = await submit(input)
  assert.equal(response.status, 201)
  const result = await response.json()
  const { id } = result.incident
  assert.deepEqual(result, { incident: { id } })
  const row = await db.findIncidentById(id)
  assert.equal(row?.fuente, "citizen")
  assert.equal(row?.latitud, input.lat)
  assert.deepEqual(row?.fuente_detalles, { descripcion: input.descripcion })
  const publicMap = await (await GET()).json()
  const tracking = await (await track(new NextRequest("http://localhost/api/incidentes/" + id), { params: Promise.resolve({ id }) })).json()
  assert.equal(tracking.atencion, "pendiente")
  for (const view of [publicMap.incidents.find((i: { id: string }) => i.id === id), tracking]) {
    assert.equal(view.latitud, -26.82)
    assert.equal(view.longitud, -65.22)
    assert.notEqual(view.ubicacion, input.ubicacion)
    assert.doesNotMatch(JSON.stringify(view), /Detalle privado|stellar_audit|zk_proof/)
  }

  // Paginación SQL, exclusión de simulados y ordenamiento en /api/public/incidentes
  const nowIso = new Date().toISOString()
  await db.insertIncident({ tipo: "flood", severidad: "critical", ubicacion: "Piura Norte", latitud: -5.19, longitud: -80.63, personas_afectadas: 800, fuente: "social", fuente_detalles: { validated: true }, estado: "activo", created_at: nowIso, updated_at: nowIso })
  await db.insertIncident({ tipo: "flood", severidad: "low", ubicacion: "Simulado oculto", latitud: -5.2, longitud: -80.6, personas_afectadas: 9999, fuente: "social", fuente_detalles: { simulated: true }, estado: "activo", created_at: nowIso, updated_at: nowIso })

  const totalReports = await db.countIncidents({ estado: "activo", onlyReports: true })
  const page1 = await (await GET(new Request("http://localhost/api/public/incidentes?limit=2&offset=0&sort=affected"))).json()
  assert.equal(page1.incidents.length, 2)
  assert.equal(page1.total, totalReports)
  assert.equal(page1.hasMore, totalReports > 2)
  assert.equal(page1.incidents[0].personas_afectadas, 800)
  assert.equal(page1.incidents.some((i: { ubicacion: string }) => i.ubicacion === "Simulado oculto"), false)

  const filteredSearch = await (await GET(new Request("http://localhost/api/public/incidentes?q=Piura"))).json()
  assert.equal(filteredSearch.total, 1)
  assert.equal(filteredSearch.incidents[0].ubicacion, "Piura Norte")
})

test("geographic alert subscriptions, RSS/JSON feeds and one-click unsubscribe work end-to-end with privacy", async () => {
  const { POST: subscribe } = await import("../app/api/public/suscripciones/route")
  const { GET: unsubscribeGet } = await import("../app/api/public/suscripciones/baja/route")
  const { GET: getFeed } = await import("../app/api/public/feed/route")
  const { dispatchAlertNotificationsForIncidents } = await import("../lib/services/alert-subscription-service")

  // Rechaza webhooks inseguros (HTTP o IP privada/metadata)
  const unsafeRes = await subscribe(
    new Request("http://localhost/api/public/suscripciones", {
      method: "POST",
      body: JSON.stringify({
        nombreZona: "Piura",
        lat: -5.19,
        lng: -80.63,
        radioKm: 50,
        webhookUrl: "http://169.254.169.254/latest/meta-data",
      }),
    }),
  )
  assert.equal(unsafeRes.status, 400)

  // Crea suscripción válida por correo para Piura (radio 100 km, severidad alta+)
  const subRes = await subscribe(
    new Request("http://localhost/api/public/suscripciones", {
      method: "POST",
      body: JSON.stringify({
        nombreZona: "Piura y Costa Norte",
        lat: -5.19,
        lng: -80.63,
        radioKm: 100,
        severidadMinima: "high",
        email: "vecino.piura@example.test",
      }),
    }),
  )
  assert.equal(subRes.status, 201)
  const subJson = await subRes.json()
  assert.equal(subJson.subscribed, true)
  assert.equal(subJson.subscription.nombre_zona, "Piura y Costa Norte")
  assert.equal(JSON.stringify(subJson).includes("unsubscribe_token"), false)

  const activeSubs = await db.listActiveAlertSubscriptions()
  assert.equal(activeSubs.length, 1)
  const subRow = activeSubs[0]

  // Incidente dentro del radio hace match exactamente una vez (idempotente)
  const nowIso = new Date().toISOString()
  const piuraFlood = await db.insertIncident({
    tipo: "flood",
    severidad: "critical",
    ubicacion: "Desborde Río Piura",
    latitud: -5.21,
    longitud: -80.62,
    personas_afectadas: 450,
    fuente: "social",
    fuente_detalles: { validated: true, official_feed: true },
    estado: "activo",
    created_at: nowIso,
    updated_at: nowIso,
  })

  const firstDispatch = await dispatchAlertNotificationsForIncidents([piuraFlood])
  assert.equal(firstDispatch.matched, 1)
  const duplicateDispatch = await dispatchAlertNotificationsForIncidents([piuraFlood])
  assert.equal(duplicateDispatch.matched, 0)

  // Feed RSS y JSON regional filtran por corredor y nunca exponen direcciones ciudadanas privadas ni simulados
  const rssRes = await getFeed(new Request("http://localhost/api/public/feed?region=costa-norte-peru&format=rss"))
  assert.equal(rssRes.status, 200)
  const rssText = await rssRes.text()
  assert.match(rssText, /Desborde Río Piura/)
  assert.doesNotMatch(rssText, /Simulado oculto|Dirección privada/)

  const jsonFeedRes = await getFeed(new Request("http://localhost/api/public/feed?lat=-5.19&lng=-80.63&km=50&format=json"))
  assert.equal(jsonFeedRes.status, 200)
  const jsonFeed = await jsonFeedRes.json()
  assert.ok(jsonFeed.total_incidents >= 2)
  assert.doesNotMatch(JSON.stringify(jsonFeed), /Simulado oculto|Dirección privada/)

  // Baja en 1 clic desactiva la suscripción
  const unsubRes = await unsubscribeGet(
    new Request(`http://localhost/api/public/suscripciones/baja?token=${encodeURIComponent(subRow.unsubscribe_token)}`),
  )
  assert.equal(unsubRes.status, 200)
  assert.match(await unsubRes.text(), /Suscripción cancelada/)
  assert.equal((await db.listActiveAlertSubscriptions()).length, 0)
})
