import { timingSafeEqual } from "node:crypto"
import { NextRequest } from "next/server"
import { auditAdmin, requireStaff } from "@/lib/auth"
import { apiError, apiSuccess } from "@/lib/services/api-response"
import { isOfficialIngestEnabled, runOfficialIngest } from "@/lib/services/official-ingest-service"

export const dynamic = "force-dynamic"

function safeSecretEquals(supplied: string | null | undefined, configured: string | undefined): boolean {
  if (!supplied || !configured) return false
  const a = Buffer.from(supplied)
  const b = Buffer.from(configured)
  return a.length === b.length && timingSafeEqual(a, b)
}

function hasValidCronToken(request: NextRequest): boolean {
  const authHeader = request.headers.get("authorization")
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null
  return (
    safeSecretEquals(bearer, process.env.CRON_SECRET) ||
    safeSecretEquals(request.headers.get("x-api-secret"), process.env.API_SECRET)
  )
}

async function handleIngest(request: NextRequest) {
  const viaToken = hasValidCronToken(request)
  if (!viaToken) {
    try {
      await requireStaff("admin")
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No autorizado"
      const status = msg === "No autorizado" ? 401 : 403
      return apiError(msg, status)
    }
  }

  try {
    const searchParams = request.nextUrl.searchParams
    const dryRun = searchParams.get("dryRun") === "true"
    const force = !viaToken && searchParams.get("force") === "true"

    if (!force && !(await isOfficialIngestEnabled())) {
      return apiSuccess({
        skipped: true,
        reason: "official_ingest_paused",
        timestamp: new Date().toISOString(),
      })
    }

    const result = await runOfficialIngest({ dryRun })

    if (!viaToken) {
      await auditAdmin("official_ingest_sync", {
        dry_run: dryRun,
        force,
        created: result.created,
        updated: result.updated,
        sources: result.sourcesSucceeded,
      })
    }

    return apiSuccess({
      ...result,
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return apiError(message, 503)
  }
}

export async function GET(request: NextRequest) {
  return handleIngest(request)
}

export async function POST(request: NextRequest) {
  return handleIngest(request)
}
