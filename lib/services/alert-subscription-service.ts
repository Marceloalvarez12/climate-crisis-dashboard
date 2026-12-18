import { randomBytes } from "node:crypto"
import { lookup } from "node:dns/promises"
import { getDb, type AlertSubscription } from "@/lib/db"
import { PUBLIC_APP_URL, toPublicShareIncident, type PublicShareIncident } from "@/lib/public-incident"
import {
  escapeXml,
  haversineKm,
  isPrivateOrReservedIp,
  isSafeWebhookUrlFormat,
  meetsMinimumSeverity,
} from "@/lib/regions"
import { isMailConfigured, sendMail } from "@/lib/services/resend-service"
import type { DbIncident } from "@/lib/types"

const MAX_ZONES_PER_TARGET = 5

export class SubscriptionValidationError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

/**
 * Valida formato HTTPS y resuelve DNS del destino para impedir SSRF hacia redes internas o metadata cloud.
 */
export async function assertSafeWebhookDestination(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim()
  if (!isSafeWebhookUrlFormat(trimmed)) {
    throw new SubscriptionValidationError(
      "El webhook debe usar HTTPS con un dominio público válido (sin localhost ni IPs privadas).",
      400,
    )
  }
  const parsed = new URL(trimmed)
  let resolved: Array<{ address: string }>
  try {
    resolved = await lookup(parsed.hostname, { all: true })
  } catch {
    throw new SubscriptionValidationError("No se pudo resolver el dominio del webhook.", 400)
  }
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw new SubscriptionValidationError("El destino del webhook apunta a una dirección restringida.", 400)
  }
  return parsed.toString()
}

export interface CreateZoneSubscriptionInput {
  nombreZona: string
  lat: number
  lng: number
  radioKm: number
  severidadMinima: "low" | "medium" | "high" | "critical"
  tipos?: string[]
  email?: string
  webhookUrl?: string
}

export async function createZoneSubscription(input: CreateZoneSubscriptionInput): Promise<{
  subscription: Pick<AlertSubscription, "id" | "nombre_zona" | "latitud" | "longitud" | "radio_km" | "severidad_minima" | "tipos">
  rssUrl: string
  jsonFeedUrl: string
  mailConfigured: boolean
  welcomeEmailSent: boolean
}> {
  const email = input.email?.trim().toLowerCase() || null
  const webhookUrl = input.webhookUrl?.trim() ? await assertSafeWebhookDestination(input.webhookUrl) : null

  if (!email && !webhookUrl) {
    throw new SubscriptionValidationError("Ingresá un correo electrónico o un webhook HTTPS.", 400)
  }

  const db = await getDb()
  const existingCount = await db.countActiveSubscriptionsByTarget({ email, webhookUrl })
  if (existingCount >= MAX_ZONES_PER_TARGET) {
    throw new SubscriptionValidationError(
      `Alcanzaste el máximo de ${MAX_ZONES_PER_TARGET} zonas activas para este destino. Podés dar de baja alguna desde tus alertas previas.`,
      409,
    )
  }

  const token = randomBytes(24).toString("base64url")
  const created = await db.createAlertSubscription({
    nombre_zona: input.nombreZona.trim().slice(0, 120),
    latitud: Math.round(input.lat * 10000) / 10000,
    longitud: Math.round(input.lng * 10000) / 10000,
    radio_km: Math.round(input.radioKm),
    severidad_minima: input.severidadMinima,
    tipos: input.tipos ?? [],
    email,
    webhook_url: webhookUrl,
    unsubscribe_token: token,
  })

  const feedQuery = new URLSearchParams({
    lat: created.latitud.toFixed(4),
    lng: created.longitud.toFixed(4),
    km: String(created.radio_km),
    minSeverity: created.severidad_minima,
  })
  const rssUrl = `${PUBLIC_APP_URL}/api/public/feed?${feedQuery.toString()}&format=rss`
  const jsonFeedUrl = `${PUBLIC_APP_URL}/api/public/feed?${feedQuery.toString()}&format=json`
  const unsubscribeUrl = `${PUBLIC_APP_URL}/api/public/suscripciones/baja?token=${encodeURIComponent(token)}`

  let welcomeEmailSent = false
  if (email && isMailConfigured()) {
    const safeZone = escapeXml(created.nombre_zona)
    const sent = await sendMail(
      email,
      `Zntinel · Alertas activadas para ${created.nombre_zona}`,
      `<div style="font-family:sans-serif;max-width:560px;line-height:1.5;color:#111">
        <h2 style="margin-bottom:8px">Suscripción de alertas activada</h2>
        <p>Vas a recibir avisos cuando se registre una alerta verificada o reporte ciudadano dentro de <strong>${created.radio_km} km</strong> de <strong>${safeZone}</strong>.</p>
        <p><a href="${PUBLIC_APP_URL}/mapa?lat=${created.latitud}&lng=${created.longitud}&zoom=8">Abrir zona en el mapa en vivo</a> · <a href="${rssUrl}">Feed RSS de esta zona</a></p>
        <hr style="border:0;border-top:1px solid #e5e7eb;margin:20px 0" />
        <p style="font-size:12px;color:#6b7280">Para dejar de recibir alertas en cualquier momento: <a href="${unsubscribeUrl}">Cancelar suscripción en 1 clic</a>.</p>
      </div>`,
    )
    welcomeEmailSent = sent.sent
  }

  return {
    subscription: {
      id: created.id,
      nombre_zona: created.nombre_zona,
      latitud: created.latitud,
      longitud: created.longitud,
      radio_km: created.radio_km,
      severidad_minima: created.severidad_minima,
      tipos: created.tipos,
    },
    rssUrl,
    jsonFeedUrl,
    mailConfigured: isMailConfigured(),
    welcomeEmailSent,
  }
}

function buildAlertEmailHtml(item: PublicShareIncident, sub: AlertSubscription, distanceKm: number): { subject: string; html: string } {
  const trackingUrl = `${PUBLIC_APP_URL}/seguimiento/${encodeURIComponent(item.id)}`
  const mapUrl = `${PUBLIC_APP_URL}/mapa?incidente=${encodeURIComponent(item.id)}`
  const unsubscribeUrl = `${PUBLIC_APP_URL}/api/public/suscripciones/baja?token=${encodeURIComponent(sub.unsubscribe_token)}`
  const affectedLine =
    item.personasAfectadas > 0
      ? `<p style="margin:6px 0"><strong>Impacto reportado:</strong> ${item.personasAfectadas.toLocaleString("es-AR")} personas afectadas</p>`
      : ""
  const summaryLine = item.resumen ? `<p style="margin:10px 0;color:#374151">${escapeXml(item.resumen)}</p>` : ""

  return {
    subject: `[Zntinel · ${item.severidadLabel}] ${item.tipoLabel} cerca de ${sub.nombre_zona}`,
    html: `<div style="font-family:sans-serif;max-width:580px;line-height:1.5;color:#111">
      <p style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#dc2626;font-weight:700;margin-bottom:4px">
        Zntinel · ${escapeXml(item.fuenteLabel)}
      </p>
      <h2 style="margin-top:0;margin-bottom:10px">${escapeXml(item.tipoLabel)} (${escapeXml(item.severidadLabel)}) — ${escapeXml(item.ubicacion)}</h2>
      <p style="margin:6px 0"><strong>Zona monitoreada:</strong> ${escapeXml(sub.nombre_zona)} (a ~${Math.round(distanceKm)} km del centro configurado)</p>
      ${affectedLine}
      ${summaryLine}
      <p style="margin:16px 0">
        <a href="${mapUrl}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;margin-right:8px">Ver en mapa en vivo</a>
        <a href="${trackingUrl}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">Seguimiento público</a>
      </p>
      <hr style="border:0;border-top:1px solid #e5e7eb;margin:20px 0" />
      <p style="font-size:12px;color:#6b7280">
        Privacidad ciudadana protegida: los reportes ciudadanos solo informan zona aproximada.
        <a href="${unsubscribeUrl}">Cancelar alertas para ${escapeXml(sub.nombre_zona)}</a>.
      </p>
    </div>`,
  }
}

async function deliverWebhook(url: string, item: PublicShareIncident, sub: AlertSubscription, distanceKm: number): Promise<boolean> {
  await assertSafeWebhookDestination(url)
  const trackingUrl = `${PUBLIC_APP_URL}/seguimiento/${encodeURIComponent(item.id)}`
  const mapUrl = `${PUBLIC_APP_URL}/mapa?incidente=${encodeURIComponent(item.id)}`
  const unsubscribeUrl = `${PUBLIC_APP_URL}/api/public/suscripciones/baja?token=${encodeURIComponent(sub.unsubscribe_token)}`
  const affectedText =
    item.personasAfectadas > 0 ? ` · ${item.personasAfectadas.toLocaleString("es-AR")} personas afectadas` : ""
  const textSummary = `🚨 Zntinel [${item.severidadLabel}] ${item.tipoLabel} — ${item.ubicacion}${affectedText} (~${Math.round(distanceKm)} km de ${sub.nombre_zona}). Mapa: ${mapUrl}`

  const res = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Zntinel-Alerts/1.0",
    },
    body: JSON.stringify({
      event: "zntinel.alert",
      text: textSummary,
      content: textSummary,
      zone: {
        name: sub.nombre_zona,
        radiusKm: sub.radio_km,
        distanceKm: Math.round(distanceKm * 10) / 10,
      },
      incident: item,
      trackingUrl,
      mapUrl,
      unsubscribeUrl,
    }),
  })
  return res.ok
}

/**
 * Evalúa incidentes nuevos contra suscripciones activas por radio Haversine y
 * despacha notificaciones idempotentes (correo y/o webhook HTTPS seguro).
 * Nunca expone coordenadas exactas ni contacto de reportes ciudadanos.
 */
export async function dispatchAlertNotificationsForIncidents(incidents: DbIncident[]): Promise<{
  matched: number
  sentEmail: number
  sentWebhook: number
}> {
  const candidates = incidents
    .map((inc) => toPublicShareIncident(inc))
    .filter((inc): inc is PublicShareIncident => inc !== null && !inc.pendienteValidacion)

  if (candidates.length === 0) {
    return { matched: 0, sentEmail: 0, sentWebhook: 0 }
  }

  const db = await getDb()
  const subscriptions = await db.listActiveAlertSubscriptions()
  if (subscriptions.length === 0) {
    return { matched: 0, sentEmail: 0, sentWebhook: 0 }
  }

  let matched = 0
  let sentEmail = 0
  let sentWebhook = 0

  for (const item of candidates) {
    for (const sub of subscriptions) {
      if (!meetsMinimumSeverity(item.severidad, sub.severidad_minima)) continue
      if (sub.tipos.length > 0 && !sub.tipos.includes(item.tipo)) continue

      const distanceKm = haversineKm(sub.latitud, sub.longitud, item.latitud, item.longitud)
      if (distanceKm > sub.radio_km) continue

      const claimed = await db.claimSubscriptionDelivery(sub.id, item.id)
      if (!claimed) continue
      matched++

      if (sub.email && isMailConfigured()) {
        const msg = buildAlertEmailHtml(item, sub, distanceKm)
        const mailRes = await sendMail(sub.email, msg.subject, msg.html)
        if (mailRes.sent) sentEmail++
      }

      if (sub.webhook_url) {
        try {
          if (await deliverWebhook(sub.webhook_url, item, sub, distanceKm)) {
            sentWebhook++
          }
        } catch (err) {
          console.warn("[AlertSubscription] Webhook delivery failed:", err instanceof Error ? err.message : "error")
        }
      }
    }
  }

  return { matched, sentEmail, sentWebhook }
}
