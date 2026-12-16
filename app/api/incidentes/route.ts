import { NextRequest } from "next/server"
import { z } from "zod"
import { IncidentService } from "@/lib/services/incident-service"
import { apiSuccess, apiError, apiValidationError } from "@/lib/services/api-response"
import { IncidentCreateSchema, IncidentPatchSchema } from "@/lib/validation"
import { CONFIG } from "@/lib/config"
import { requireStaff } from "@/lib/auth"
import { getDb } from "@/lib/db"
import { isNonReportIncident } from "@/lib/types"

const WINDOW_HOURS: Record<string, number> = {
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
}

const IncidentListQuerySchema = z.object({
  estado: z.enum(["activo", "atendido"]).default("activo"),
  limit: z.coerce.number().int().min(1).max(CONFIG.INCIDENTS.MAX_ACTIVE).optional(),
  offset: z.coerce.number().int().min(0).max(50_000).optional(),
  window: z.enum(["24h", "7d", "30d", "all"]).default("all"),
  sort: z.enum(["recent", "severity", "affected"]).default("recent"),
  tipo: z.enum(["flood", "fire", "storm", "looting", "violence", "accident", "general"]).optional(),
  severidad: z.enum(["critical", "high", "medium", "low"]).optional(),
  fuente: z.enum(["citizen", "social", "sensor", "camera"]).optional(),
  q: z.string().trim().max(120).optional(),
  meta: z.enum(["true", "false"]).optional(),
})

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const parsed = IncidentListQuerySchema.safeParse(Object.fromEntries(searchParams.entries()))
    if (!parsed.success) {
      return apiValidationError(parsed.error.flatten())
    }
    const { estado, limit, offset, window: timeWindow, sort, tipo, severidad, fuente, q, meta } = parsed.data
    const sinceIso = timeWindow !== "all"
      ? new Date(Date.now() - WINDOW_HOURS[timeWindow] * 60 * 60 * 1000).toISOString()
      : undefined

    const queryOpts = {
      limit,
      offset,
      sinceIso,
      sortBy: sort,
      tipo,
      severidad,
      fuente,
      search: q || undefined,
    }

    const data = estado === "atendido"
      ? await IncidentService.getAttendedIncidents(queryOpts)
      : await IncidentService.getActiveIncidents(queryOpts)

    if (meta === "true") {
      const total = await IncidentService.countByFilter({
        estado,
        sinceIso,
        tipo,
        severidad,
        fuente,
        search: q || undefined,
      })
      const currentOffset = offset ?? 0
      const hasMore = currentOffset + data.length < total
      return apiSuccess({ items: data, total, limit: limit ?? data.length, offset: currentOffset, hasMore })
    }

    return apiSuccess(data)
  } catch (err) {
    return apiError(String(err))
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    const parsed = IncidentCreateSchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error.flatten())
    }

    const validatedBody = { ...parsed.data, fuente_detalles: parsed.data.fuente_detalles ?? {} }

    const existing = await IncidentService.findByLocation(validatedBody.ubicacion)

    if (existing) {
      if (existing.estado === "activo") {
        return apiSuccess(existing)
      }

      if (!(await IncidentService.canCreateMore())) {
        return apiSuccess({ skipped: true, reason: "max_active_reached" })
      }

      const updated = await IncidentService.update(existing.id, {
        ...validatedBody,
        estado: "activo",
      })
      return apiSuccess(updated)
    }

    if (!(await IncidentService.canCreateMore())) {
      return apiSuccess({ skipped: true, reason: "max_active_reached" })
    }

    const created = await IncidentService.create(validatedBody)
    return apiSuccess(created)
  } catch (err) {
    return apiError(String(err))
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()

    const parsed = IncidentPatchSchema.safeParse(body)
    if (!parsed.success) {
      return apiValidationError(parsed.error.flatten())
    }

    const { id, ...updates } = parsed.data
    const { user, profile } = await requireStaff()
    if (!["admin", "operador"].includes(profile.rol)) return apiError("Acceso denegado", 403)
    const incident = await IncidentService.findById(id)
    if (!incident || isNonReportIncident(incident)) return apiError("Incidente no encontrado", 404)
    if (updates.estado === "atendido") {
      const assigned = await (await getDb()).listIncidentResources(id)
      if (assigned.some(r => ["busy", "dispatched"].includes(r.estado))) return apiError("Confirmá la liberación de los recursos antes de finalizar la atención", 409)
      const updated = await IncidentService.update(id, { ...updates, fuente_detalles: { ...incident.fuente_detalles, resolved_at: new Date().toISOString(), resolved_by: user.id } })
      return apiSuccess(updated)
    }
    const updated = await IncidentService.update(id, updates)
    return apiSuccess(updated)
  } catch (err) {
    return apiError(String(err))
  }
}

export async function DELETE(request: NextRequest) {
  try { await requireStaff("admin") } catch { return apiError("Acceso denegado", 403) }
  try {
    const body = await request.json()
    const { id } = body

    if (id) {
      await IncidentService.deleteById(id)
      return apiSuccess({ deleted: id })
    }

    return apiValidationError({ formErrors: ["Se requiere el ID del incidente"], fieldErrors: {} })
  } catch (err) {
    return apiError(String(err))
  }
}
