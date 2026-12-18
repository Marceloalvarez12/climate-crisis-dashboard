import { getDb } from "@/lib/db"
import { escapeXml } from "@/lib/regions"
import { apiError, apiSuccess } from "@/lib/services/api-response"

export const dynamic = "force-dynamic"

const TOKEN_REGEX = /^[A-Za-z0-9_-]{20,80}$/

function renderHtmlPage(title: string, body: string, status = 200) {
  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeXml(title)} · Zntinel</title>
</head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#080b0d;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:24px">
  <main style="max-width:460px;width:100%;background:#10151c;border:1px solid #2c343c;border-radius:16px;padding:28px;text-align:center">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#38bdf8;font-weight:700">Zntinel · Alertas por zona</p>
    <h1 style="margin:0 0 12px;font-size:22px">${escapeXml(title)}</h1>
    <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#cbd5e1">${body}</p>
    <a href="/mapa" style="display:inline-block;background:#e11d48;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:600;font-size:14px">Volver al mapa en vivo</a>
  </main>
</body>
</html>`
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? ""
  if (!TOKEN_REGEX.test(token)) {
    return renderHtmlPage("Enlace inválido", "El enlace de baja no es válido o está incompleto.", 400)
  }

  try {
    const db = await getDb()
    const updated = await db.unsubscribeAlertByToken(token)
    if (!updated) {
      return renderHtmlPage("Suscripción no encontrada", "Esta suscripción ya fue dada de baja o el enlace expiró.", 404)
    }
    return renderHtmlPage(
      "Suscripción cancelada",
      `Dejaste de recibir alertas automáticas para <strong>${escapeXml(updated.nombre_zona)}</strong>.`,
      200,
    )
  } catch {
    return renderHtmlPage("Servicio temporalmente no disponible", "No pudimos procesar la baja. Intentá nuevamente en unos minutos.", 503)
  }
}

export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? ""
  if (!TOKEN_REGEX.test(token)) return apiError("Token de baja inválido", 400)
  try {
    const db = await getDb()
    const updated = await db.unsubscribeAlertByToken(token)
    if (!updated) return apiError("Suscripción no encontrada", 404)
    return apiSuccess({ unsubscribed: true, zone: updated.nombre_zona })
  } catch {
    return apiError("No se pudo procesar la baja", 503)
  }
}
