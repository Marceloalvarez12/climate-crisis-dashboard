"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { BellRing, Check, CheckCircle2, Copy, Loader2, LocateFixed, Rss, Webhook, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { PUBLIC_APP_URL } from "@/lib/public-incident"
import { REGIONAL_ZONES } from "@/lib/regions"

export interface ZonePresetInput {
  name: string
  lat: number
  lng: number
  radiusKm?: number
}

interface ZoneAlertModalProps {
  open: boolean
  onClose: () => void
  initialZone?: ZonePresetInput | null
}

const SUBSCRIBABLE_REGIONS = REGIONAL_ZONES.filter((z) => z.radiusKm !== null)

export function ZoneAlertModal({ open, onClose, initialZone }: ZoneAlertModalProps) {
  const defaultRegion = SUBSCRIBABLE_REGIONS[0]
  const [origin, setOrigin] = useState(PUBLIC_APP_URL)
  const [zoneName, setZoneName] = useState(initialZone?.name || defaultRegion.shortName)
  const [lat, setLat] = useState<number>(initialZone?.lat ?? defaultRegion.lat)
  const [lng, setLng] = useState<number>(initialZone?.lng ?? defaultRegion.lng)
  const [radiusKm, setRadiusKm] = useState<number>(initialZone?.radiusKm ?? 100)
  const [minSeverity, setMinSeverity] = useState<"low" | "medium" | "high" | "critical">("high")
  const [email, setEmail] = useState("")
  const [webhookUrl, setWebhookUrl] = useState("")
  const [locating, setLocating] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [copiedFeed, setCopiedFeed] = useState(false)
  const [successData, setSuccessData] = useState<{
    zone: string
    rssUrl: string
    jsonFeedUrl: string
    mailConfigured: boolean
    usedEmail: boolean
    usedWebhook: boolean
  } | null>(null)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (!open) return
    setSuccessData(null)
    setError("")
    if (initialZone) {
      setZoneName(initialZone.name.slice(0, 110))
      setLat(Math.round(initialZone.lat * 10000) / 10000)
      setLng(Math.round(initialZone.lng * 10000) / 10000)
      setRadiusKm(initialZone.radiusKm ?? 100)
    }
  }, [open, initialZone])

  const liveRssUrl = useMemo(() => {
    const params = new URLSearchParams({
      lat: lat.toFixed(4),
      lng: lng.toFixed(4),
      km: String(radiusKm),
      minSeverity,
      format: "rss",
    })
    return `${origin.replace(/\/+$/, "")}/api/public/feed?${params.toString()}`
  }, [origin, lat, lng, radiusKm, minSeverity])

  const liveJsonUrl = useMemo(() => liveRssUrl.replace("format=rss", "format=json"), [liveRssUrl])

  if (!open) return null

  const useMyGps = () => {
    if (!navigator.geolocation) {
      setError("Tu navegador no soporta geolocalización.")
      return
    }
    setLocating(true)
    setError("")
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Math.round(pos.coords.latitude * 10000) / 10000
        const nextLng = Math.round(pos.coords.longitude * 10000) / 10000
        setLat(nextLat)
        setLng(nextLng)
        setZoneName(`Mi zona (${nextLat.toFixed(2)}°, ${nextLng.toFixed(2)}°)`)
        if (radiusKm > 250) setRadiusKm(50)
        setLocating(false)
      },
      () => {
        setError("No pudimos obtener tu ubicación GPS. Podés elegir una región arriba.")
        setLocating(false)
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    const cleanEmail = email.trim()
    const cleanWebhook = webhookUrl.trim()
    if (!cleanEmail && !cleanWebhook) {
      setError("Ingresá un correo electrónico o una URL de webhook HTTPS (o usá el Feed RSS inferior).")
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch("/api/public/suscripciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombreZona: zoneName.trim() || "Zona seleccionada",
          lat,
          lng,
          radioKm: radiusKm,
          severidadMinima: minSeverity,
          email: cleanEmail || undefined,
          webhookUrl: cleanWebhook || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || "No se pudo guardar la suscripción.")
        return
      }
      setSuccessData({
        zone: data.subscription?.nombre_zona || zoneName,
        rssUrl: data.rssUrl || liveRssUrl,
        jsonFeedUrl: data.jsonFeedUrl || liveJsonUrl,
        mailConfigured: Boolean(data.mailConfigured),
        usedEmail: Boolean(cleanEmail),
        usedWebhook: Boolean(cleanWebhook),
      })
      toast.success("Alertas por zona activadas")
    } catch {
      setError("Error de conexión al guardar la suscripción.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Suscribirse a alertas por zona"
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-700 bg-[#0f141b] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl border border-rose-500/35 bg-rose-500/15 p-2 text-rose-300">
              <BellRing className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Alertas automáticas por zona</h2>
              <p className="text-xs text-zinc-400">
                Recibí avisos cuando surja una emergencia dentro de tu radio geográfico.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar alertas por zona"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {successData ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm text-emerald-100">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>Monitoreo activo para {successData.zone}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                Radio configurado: <strong>{radiusKm} km</strong> ({lat.toFixed(2)}°, {lng.toFixed(2)}°). Cada aviso incluye enlace de baja inmediata en 1 clic.
              </p>
              {successData.usedEmail && !successData.mailConfigured && (
                <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
                  Tu suscripción quedó guardada en la base de datos; el servidor aún no tiene proveedor SMTP/Resend activo, pero el Webhook y los feeds RSS/JSON ya funcionan en vivo.
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-xs">
              <p className="font-semibold text-zinc-200">Feeds en vivo de esta zona (para lectores RSS, bots o prensa)</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={successData.rssUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 font-medium text-amber-200 hover:bg-amber-500/20"
                >
                  <Rss className="size-3.5" /> Abrir RSS 2.0
                </a>
                <a
                  href={successData.jsonFeedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 font-medium text-sky-200 hover:bg-sky-500/20"
                >
                  Abrir JSON Feed
                </a>
              </div>
            </div>

            <Button type="button" className="h-11 w-full" onClick={onClose}>
              Listo
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">1. Elegí región o GPS</span>
                <button
                  type="button"
                  disabled={locating}
                  onClick={useMyGps}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 disabled:opacity-50"
                >
                  {locating ? <Loader2 className="size-3.5 animate-spin" /> : <LocateFixed className="size-3.5" />}
                  Usar mi ubicación
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SUBSCRIBABLE_REGIONS.map((reg) => {
                  const active = Math.abs(lat - reg.lat) < 0.05 && Math.abs(lng - reg.lng) < 0.05
                  return (
                    <button
                      key={reg.slug}
                      type="button"
                      onClick={() => {
                        setZoneName(reg.shortName)
                        setLat(reg.lat)
                        setLng(reg.lng)
                        setRadiusKm(Math.min(1000, reg.radiusKm ?? 250))
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-rose-400/60 bg-rose-500/15 text-rose-200"
                          : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
                      }`}
                    >
                      {reg.shortName}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-zinc-300 sm:col-span-2">
                Nombre de referencia de la zona
                <input
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  maxLength={120}
                  required
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white outline-none focus:border-sky-400"
                  placeholder="Ej. Cuenca del Guayas, Tucumán, Piura..."
                />
              </label>

              <label className="block text-xs text-zinc-300">
                Radio de cobertura
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white outline-none focus:border-sky-400"
                >
                  <option value={25}>25 km (ciudad)</option>
                  <option value={50}>50 km (área metropolitana)</option>
                  <option value={100}>100 km (subcuenca)</option>
                  <option value={250}>250 km (provincia / cuenca)</option>
                  <option value={500}>500 km (corredor regional)</option>
                  {radiusKm > 500 && <option value={radiusKm}>{radiusKm} km (macro-región)</option>}
                </select>
              </label>

              <label className="block text-xs text-zinc-300">
                Gravedad mínima
                <select
                  value={minSeverity}
                  onChange={(e) => setMinSeverity(e.target.value as typeof minSeverity)}
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white outline-none focus:border-sky-400"
                >
                  <option value="critical">Solo Crítica</option>
                  <option value="high">Alta o Crítica (recomendado)</option>
                  <option value="medium">Media, Alta o Crítica</option>
                  <option value="low">Todas las alertas</option>
                </select>
              </label>
            </div>

            <div className="space-y-3 border-t border-zinc-800 pt-3">
              <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                2. Canal de recepción (uno o ambos)
              </span>
              <label className="block text-xs text-zinc-300">
                Correo electrónico
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={200}
                  placeholder="tu@correo.com"
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white outline-none focus:border-sky-400"
                />
              </label>

              <label className="block text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1">
                  <Webhook className="size-3.5 text-sky-400" />
                  Webhook HTTPS opcional (Slack, Discord, bot Telegram o Municipio)
                </span>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  maxLength={500}
                  placeholder="https://hooks.slack.com/... o endpoint HTTPS"
                  className="mt-1 h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-white outline-none focus:border-sky-400"
                />
              </label>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-200">
                {error}
              </p>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full bg-rose-600 font-semibold text-white hover:bg-rose-700"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
              {submitting ? "Activando alertas…" : "Activar alertas para esta zona"}
            </Button>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(liveRssUrl)
                      setCopiedFeed(true)
                      toast.success("URL de Feed RSS copiada")
                      setTimeout(() => setCopiedFeed(false), 2000)
                    } catch {
                      toast.error("No se pudo copiar el enlace RSS")
                    }
                  }}
                  className="inline-flex items-center gap-1 font-medium text-amber-300 hover:underline"
                >
                  {copiedFeed ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5" />}
                  {copiedFeed ? "RSS copiado" : "Copiar RSS de esta zona"}
                </button>
                <span>·</span>
                <a href={liveJsonUrl} target="_blank" rel="noopener noreferrer" className="text-sky-300 hover:underline">
                  JSON Feed
                </a>
              </div>
              <Link href="/situacion" onClick={onClose} className="text-zinc-300 hover:text-white hover:underline">
                Ver boletín regional ↗
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
