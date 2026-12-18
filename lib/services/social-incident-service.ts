/**
 * lib/services/social-incident-service.ts
 *
 * Pipeline único de ingesta de menciones en redes sociales:
 *
 *   post ──► ¿contiene #AlertaTucuman? ──no──► ignored
 *                    │ sí
 *                    ▼
 *            ¿ya fue procesado? ──sí──► duplicate
 *                    │ no
 *                    ▼
 *     análisis IA (OpenRouter → Gemini → reglas) ──no es emergencia──► rejected
 *                    │
 *                    ▼
 *     georreferenciación (geo del post → nomenclátor → aproximada)
 *                    │
 *        ¿incidente activo en el mismo lugar? ──sí──► corroborated
 *                    │ no
 *                    ▼
 *        ¿límite de activos? ──sí──► skipped
 *                    │ no
 *                    ▼
 *                 created  (PostgreSQL → actualización del mapa)
 *
 * Lo usan tanto el webhook POST /api/social/mention como el SocialMediaAgent.
 */

import { CONFIG } from "@/lib/config"
import { isNonReportIncident } from "@/lib/types"
import { LlmAnalyzer } from "@/lib/agents/llm-analyzer"
import { analyzePostHeuristically } from "@/lib/agents/heuristic-analyzer"
import { containsTriggerHashtag, extractHashtags, TRIGGER_HASHTAG } from "@/lib/agents/hashtag"
import { findPlaceInText } from "@/lib/agents/tucuman-gazetteer"
import { getConfigNumber } from "@/lib/services/config-service"
import { getDb } from "@/lib/db"
import type { GeminiAnalysis, MentionOutcome, SocialPlatform, SocialPost } from "@/lib/agents/types"

const TYPE_MAP: Record<string, string> = {
  flood:      "flood",
  fire:       "fire",
  storm:      "storm",
  accident:   "accident",
  looting:    "looting",
  violence:   "violence",
  earthquake: "general",
  general:    "general",
  none:       "general",
}

const SEVERITY_RANK = ["low", "medium", "high", "critical"] as const

export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  twitter:   "X (Twitter)",
  facebook:  "Facebook",
  instagram: "Instagram",
  tiktok:    "TikTok",
  mock:      "Feed simulado",
  usgs:      "USGS Earthquake Feed",
  eonet:     "NASA EONET",
}

// La capa de datos usa Neon/PostgreSQL sin fallback a memoria — ver lib/db.ts

let llm: LlmAnalyzer | null = null

async function analyze(post: SocialPost): Promise<{ analysis: GeminiAnalysis; analyzer: "llm" | "heuristic" }> {
  if (LlmAnalyzer.hasAnyProvider()) {
    llm ??= new LlmAnalyzer()
    const analysis = await llm.analyzePosts([post])
    // confidence 0 + isIncident=false es la respuesta vacía que devuelven los analizadores ante un error
    const failed = !analysis.isIncident && analysis.confidence === 0
    if (!failed) return { analysis: { ...analysis, relatedPostIds: [post.id] }, analyzer: "llm" }
    console.warn("[SocialIngest] LLM no disponible, usando análisis por reglas")
  }
  return { analysis: analyzePostHeuristically(post), analyzer: "heuristic" }
}

function resolveLocation(post: SocialPost, analysis: GeminiAnalysis) {
  const place = findPlaceInText(analysis.locationName, post.text, post.location)
  if (post.geoLat !== undefined && post.geoLng !== undefined) {
    return { nombre: place?.nombre ?? analysis.locationName ?? post.location ?? "Ubicación del reporte", lat: post.geoLat, lng: post.geoLng }
  }
  if (place) return { nombre: place.nombre, lat: place.lat, lng: place.lng }
  if (analysis.coordinatesInferred) return { nombre: analysis.locationName, ...analysis.coordinatesInferred }
  return null
}

function maxSeverity(a: string, b: string): string {
  return SEVERITY_RANK[Math.max(SEVERITY_RANK.indexOf(a as never), SEVERITY_RANK.indexOf(b as never), 0)]
}

export interface IngestOptions {
  /** Ejecuta filtro + análisis sin escribir en la base de datos */
  dryRun?: boolean
}

export async function ingestSocialPost(post: SocialPost, { dryRun = false }: IngestOptions = {}): Promise<MentionOutcome> {
  // Fuentes autoritativas (USGS, EONET) no usan hashtag: su propia API
  // es la verificación. El campo `hashtag` del outcome refleja qué lo disparó.
  const trigger = post.trusted ? PLATFORM_LABELS[post.platform] ?? post.platform : TRIGGER_HASHTAG
  const base = { postId: post.id, platform: post.platform, author: post.author, hashtag: trigger }

  if (!post.trusted && !containsTriggerHashtag(post.text)) {
    return { ...base, status: "ignored", reason: `El post no contiene ${TRIGGER_HASHTAG}` }
  }

  const db = dryRun ? null : await getDb()

  if (db) {
    const dup = await db.findIncidentByPostId(post.id)
    if (dup) return { ...base, status: "duplicate", incidentId: dup.id, reason: "Post ya procesado" }
  }

  // Fuentes trusted traen su propio análisis determinístico
  const { analysis, analyzer } = post.preAnalysis
    ? { analysis: post.preAnalysis, analyzer: "api" as const }
    : await analyze(post)

  // Umbral configurable desde /admin (config_sistema.confidence_threshold)
  const minConfidence = await getConfigNumber("confidence_threshold", CONFIG.AI.MIN_CONFIDENCE_TO_PERSIST)
  if (!analysis.isIncident || analysis.confidence < minConfidence) {
    return { ...base, status: "rejected", analyzer, analysis, reason: analysis.reasoning }
  }

  const location = resolveLocation(post, analysis)
  if (!location) return { ...base, status: "rejected", analyzer, analysis, reason: "No se pudo localizar el reporte; se requiere una ubicación verificable" }
  analysis.locationName = location.nombre

  if (!db) {
    return { ...base, status: "created", analyzer, analysis, location: location.nombre, reason: "dryRun: no se persistió" }
  }

  const corroboration = {
    post_id:  post.id,
    platform: post.platform,
    author:   post.author,
    content:  post.text,
    at:       new Date().toISOString(),
  }

  // ── Corroboración: ya hay un incidente activo en ese lugar ────────────────
  const existing = await db.findIncidentByUbicacion(location.nombre, { estado: "activo" })

  const current = existing && !isNonReportIncident(existing) ? existing : null
  if (current) {
    const details = (current.fuente_detalles ?? {}) as Record<string, unknown>
    const aiAnalysis = (details.ai_analysis ?? {}) as Record<string, unknown>
    const updated = await db.updateIncident(current.id, {
      severidad:          maxSeverity(current.severidad, analysis.severity),
      personas_afectadas: Math.max(current.personas_afectadas ?? 0, analysis.affectedPeopleEst),
      fuente_detalles: {
        ...details,
        reports_count:    Number(details.reports_count ?? 1) + 1,
        related_post_ids: [...((details.related_post_ids as string[]) ?? []), post.id],
        corroborations:   [...((details.corroborations as unknown[]) ?? []), corroboration].slice(-10),
        ai_analysis: {
          ...aiAnalysis,
          confidence: Math.min(99, Number(aiAnalysis.confidence ?? analysis.confidence) + CONFIG.SOCIAL.CORROBORATION_CONFIDENCE_BOOST),
        },
      },
      updated_at: new Date().toISOString(),
    })
    if (!updated) throw new Error("Failed to corroborate incident: not found")
    return { ...base, status: "corroborated", analyzer, analysis, incidentId: current.id, location: location.nombre }
  }

  const [activeCount, maxActive] = await Promise.all([
    db.countIncidents({ estado: "activo", onlyReports: true }),
    getConfigNumber("max_active_incidents", CONFIG.INCIDENTS.MAX_ACTIVE),
  ])
  if (activeCount >= maxActive) {
    return { ...base, status: "skipped", analyzer, analysis, location: location.nombre, reason: `Límite de ${maxActive} incidentes activos alcanzado` }
  }

  // A pending social report has no blockchain key until an entity is confirmed.
  const now = new Date().toISOString()

  const inserted = await db.insertIncident({
      tipo:               TYPE_MAP[analysis.type] ?? "general",
      severidad:          analysis.severity,
      ubicacion:          location.nombre,
      latitud:            location.lat,
      longitud:           location.lng,
      personas_afectadas: analysis.affectedPeopleEst,
      fuente:             post.trusted ? "sensor" : "social",
      fuente_detalles: {
        platform:         PLATFORM_LABELS[post.platform] ?? post.platform,
        platform_id:      post.platform,
        username:         post.author,
        author_url:       post.authorUrl,
        content:          post.text,
        imageUrl:         post.imageUrl,
        post_id:          post.id,
        posted_at:        post.postedAt.toISOString(),
        hashtag:          post.trusted ? trigger : TRIGGER_HASHTAG,
        hashtags:         extractHashtags(post.text),
        ...(post.trusted ? { source_api: post.platform, source_url: post.authorUrl } : {}),
        reports_count:    1,
        related_post_ids: [post.id],
        corroborations:   [],
        analyzer,
        ai_analysis: {
          summary:          analysis.summary,
          reasoning:        analysis.reasoning,
          suggestedActions: analysis.suggestedActions,
          confidence:       analysis.confidence,
          relatedPostIds:   [post.id],
        },
      },
      estado:     "activo",
      created_at: now,
      updated_at: now,
    })

  if (post.trusted) {
    try {
      const { dispatchAlertNotificationsForIncidents } = await import("@/lib/services/alert-subscription-service")
      await dispatchAlertNotificationsForIncidents([inserted])
    } catch {
      // El envío a suscriptores no interrumpe el registro del incidente.
    }
  }

  console.log(`[SocialIngest] ${TRIGGER_HASHTAG} → incidente "${location.nombre}" (${analysis.type}, ${analysis.confidence}% vía ${analyzer})`)
  return { ...base, status: "created", analyzer, analysis, incidentId: inserted.id, location: location.nombre }
}
