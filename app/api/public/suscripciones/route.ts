import { z } from "zod"
import { apiError, apiSuccess } from "@/lib/services/api-response"
import {
  SubscriptionValidationError,
  createZoneSubscription,
} from "@/lib/services/alert-subscription-service"

export const dynamic = "force-dynamic"

const IncidentTypeEnum = z.enum(["flood", "fire", "storm", "looting", "violence", "accident", "general"])

const SubscriptionSchema = z
  .object({
    nombreZona: z.string().trim().min(2).max(120),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radioKm: z.number().int().min(10).max(1000).default(100),
    severidadMinima: z.enum(["low", "medium", "high", "critical"]).default("high"),
    tipos: z.array(IncidentTypeEnum).max(7).optional(),
    email: z.string().trim().email().max(200).optional().or(z.literal("")),
    webhookUrl: z.string().trim().max(500).optional().or(z.literal("")),
  })
  .strict()

export async function POST(request: Request) {
  const raw = await request.json().catch(() => null)
  const parsed = SubscriptionSchema.safeParse(raw)
  if (!parsed.success) {
    return apiError("Revisá los datos de la zona, correo o webhook.", 400)
  }

  try {
    const result = await createZoneSubscription({
      nombreZona: parsed.data.nombreZona,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      radioKm: parsed.data.radioKm,
      severidadMinima: parsed.data.severidadMinima,
      tipos: parsed.data.tipos,
      email: parsed.data.email || undefined,
      webhookUrl: parsed.data.webhookUrl || undefined,
    })

    return apiSuccess({ subscribed: true, ...result }, 201)
  } catch (err) {
    if (err instanceof SubscriptionValidationError) {
      return apiError(err.message, err.status)
    }
    return apiError("No pudimos activar la suscripción en este momento.", 503)
  }
}
