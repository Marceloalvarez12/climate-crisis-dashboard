/**
 * lib/services/resend-service.ts
 *
 * Envío de emails transaccionales vía Resend.
 * Documentación: https://resend.com/docs
 *
 * Variables de entorno requeridas:
 *   RESEND_API_KEY  — API key de resend.com (re env_...)
 *   MAIL_FROM       — remitente verificado (ej: "Zntinel <onboarding@resend.dev>")
 *                     En producción usar un dominio verificado en Resend.
 *
 * Comportamiento si falta configuración: sendMail() retorna { sent: false, reason }
 * — nunca lanza. El envío de email es "nice to have": el reporte debe
 * funcionar aunque el mail falle.
 */

interface SendMailResult {
  sent: boolean
  id?: string
  reason?: string
}

export function isMailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM)
}

/**
 * Envía un email HTML+texto. Fire-and-forget friendly: nunca lanza.
 */
export async function sendMail(to: string, subject: string, html: string): Promise<SendMailResult> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM

  if (!apiKey || !from) {
    console.warn("[Resend] MAIL no configurado — envío omitido. Setear RESEND_API_KEY y MAIL_FROM.")
    return { sent: false, reason: "not_configured" }
  }

  try {
    const { Resend } = await import("resend")
    const resend = new Resend(apiKey)
    const { data, error } = await resend.emails.send({ from, to, subject, html })

    if (error) {
      console.warn("[Resend] API error:", error)
      return { sent: false, reason: error.message ?? "api_error" }
    }
    return { sent: true, id: data?.id }
  } catch (err) {
    console.warn("[Resend] send failed:", err)
    return { sent: false, reason: err instanceof Error ? err.message : "unknown" }
  }
}


export function buildReportConfirmationEmail(incidentId: string) {
  const url = new URL("/seguimiento/" + encodeURIComponent(incidentId), process.env.APP_URL)
  return {
    subject: "Zntinel · Reporte recibido",
    html: `<h1>Recibimos tu reporte</h1><p>Guardá este código de seguimiento</p>
      <p><strong>${incidentId}</strong></p><a href="${url.href}">Consultar el estado del reporte</a>`,
  }
}
