import { IncidentService } from "@/lib/services/incident-service"
import { apiSuccess, apiError } from "@/lib/services/api-response"
import { inReportArea } from "@/lib/report-area"
import { z } from "zod"

const ReportSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  tipo: z.enum(["flood", "fire", "storm", "looting", "violence", "accident", "general"]),
  severidad: z.enum(["critical", "high", "medium", "low"]).default("medium"),
  ubicacion: z.string().trim().min(2).max(200),
  personasAfectadas: z.number().int().min(0).max(100000).default(0),
  descripcion: z.string().max(500).optional(),
  contacto: z.string().max(200).email().optional(),
}).strict()

export async function POST(request: Request) {
  const parsed = ReportSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return apiError("Revisá los datos del reporte.", 400)
  const params = parsed.data
  if (!inReportArea(params)) return apiError("Las coordenadas del reporte no son válidas.", 400)

  try {
    const incident = await IncidentService.create({
      tipo: params.tipo,
      severidad: params.severidad,
      ubicacion: params.ubicacion,
      latitud: params.lat,
      longitud: params.lng,
      personas_afectadas: params.personasAfectadas,
      fuente: "citizen",
      estado: "activo",
      fuente_detalles: {
        descripcion: params.descripcion,
        contacto: params.contacto,
      },
    })

    let mail: "sent" | "failed" | undefined
    if (params.contacto) {
      try {
        const { buildReportConfirmationEmail, sendMail } = await import("@/lib/services/resend-service")
        const message = buildReportConfirmationEmail(incident.id)
        const result = await Promise.race([
          sendMail(params.contacto, message.subject, message.html),
          new Promise<{ sent: false }>(resolve => setTimeout(() => resolve({ sent: false }), 5000)),
        ])
        mail = result.sent ? "sent" : "failed"
      } catch {
        mail = "failed"
      }
    }

    try {
      const { dispatchAlertNotificationsForIncidents } = await import("@/lib/services/alert-subscription-service")
      await Promise.race([
        dispatchAlertNotificationsForIncidents([incident]),
        new Promise(resolve => setTimeout(resolve, 4000)),
      ])
    } catch {
      // El despacho a suscriptores nunca bloquea el registro del reporte ciudadano.
    }

    return apiSuccess({ incident: { id: incident.id }, mail }, 201)
  } catch {
    return apiError("No pudimos guardar el reporte. Volvé a intentarlo.", 503)
  }
}
