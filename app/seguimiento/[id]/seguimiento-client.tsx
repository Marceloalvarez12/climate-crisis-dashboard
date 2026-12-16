"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2, ShieldAlert, Clock, MapPin, CheckCircle2, Copy, Users, Share2 } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { ShareAlertBar } from "@/components/shared/share-alert-bar"
import {
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_SOURCE_BADGES,
  INCIDENT_TYPE_LABELS,
  buildIncidentShareText,
} from "@/lib/public-incident"
import { toast } from "sonner"
import type { DbIncident } from "@/lib/types"

export function SeguimientoClient({ id }: { id: string }) {
  const [incident, setIncident] = useState<
    (DbIncident & { atencion?: "pendiente" | "en_camino" | "en_atencion" | "atendido" }) | null
  >(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  useEffect(() => {
    if (!id) return

    const fetchIncident = async () => {
      try {
        const res = await fetch(`/api/incidentes/${id}`)
        if (!res.ok) {
          if (res.status === 404) {
            setIncident(null)
            setLoadError(false)
            return
          }
          throw new Error("Error al consultar el reporte")
        }
        const json = await res.json()
        setIncident(json)
        setLoadError(false)
      } catch {
        setLoadError(true)
      } finally {
        setLoading(false)
      }
    }

    void fetchIncident()
    const interval = setInterval(fetchIncident, 10000)
    return () => clearInterval(interval)
  }, [id])

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center text-zinc-400 gap-3">
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="text-sm">Cargando seguimiento...</p>
      </div>
    )
  }

  if (!incident) {
    return (
      <div className="min-h-screen bg-neutral-950 flex flex-col items-center justify-center text-zinc-400 px-4 text-center gap-4">
        <ShieldAlert className="h-12 w-12 text-red-400" />
        <h1 className="text-xl font-bold text-white">
          {loadError ? "No se pudo cargar el seguimiento" : "Reporte no encontrado"}
        </h1>
        <p className="text-sm max-w-md">
          {loadError
            ? "Revisá la conexión y volvé a intentarlo."
            : "El código de seguimiento no corresponde a ningún incidente registrado."}
        </p>
        {loadError ? (
          <Button variant="outline" onClick={() => window.location.reload()}>
            Reintentar
          </Button>
        ) : (
          <Button variant="outline" asChild>
            <Link href="/reportar">Volver a reportar</Link>
          </Button>
        )}
      </div>
    )
  }

  const severityColor: Record<string, string> = {
    critical: "bg-red-500/20 text-red-400 border-red-500/30",
    high: "bg-orange-500/20 text-orange-400 border-orange-500/30",
    medium: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
    low: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  }

  const copyTrackingId = async () => {
    try {
      await navigator.clipboard.writeText(incident.id)
    } catch {
      toast.error("Seleccioná el código para copiarlo manualmente")
      return
    }
    setCopiedId(true)
    toast.success("Código de seguimiento copiado")
    setTimeout(() => setCopiedId(false), 2000)
  }

  const statusSteps = [
    { label: "Alerta registrada", done: true },
    {
      label: "Recurso asignado",
      done: ["en_camino", "en_atencion", "atendido"].includes(incident.atencion ?? ""),
    },
    { label: "Atención finalizada", done: incident.estado === "atendido" },
  ]
  const statusLabels: Record<string, string> = {
    pendiente: "Esperando asignación",
    en_camino: "Recurso en camino",
    en_atencion: "En atención",
    atendido: "Atendido",
  }

  const shareText = buildIncidentShareText({
    tipo: incident.tipo,
    severidad: incident.severidad,
    ubicacion: incident.ubicacion,
    personasAfectadas: incident.personas_afectadas,
  })

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900 via-neutral-950 to-black text-foreground antialiased">
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:14px_24px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] pointer-events-none" />

      <PageHeader title="Seguimiento público" backHref="/mapa" backLabel="Volver al mapa" />

      <main className="relative mx-auto max-w-3xl px-4 py-8 md:px-6 md:py-10">
        {loadError && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200"
          >
            No se pudo actualizar el estado. Mostramos la última información disponible y volveremos a intentar.
          </p>
        )}
        <div className="text-center space-y-3 mb-8">
          <Badge className="bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/15 border-indigo-500/20 text-xs px-3 py-1 font-mono uppercase tracking-wider">
            {INCIDENT_SOURCE_BADGES[incident.fuente] ?? "Alerta registrada"}
          </Badge>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
            {INCIDENT_TYPE_LABELS[incident.tipo] ?? incident.tipo} · {incident.ubicacion}
          </h1>
          <div className="mx-auto flex max-w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2">
            <span className="text-[10px] font-mono lowercase tracking-wider text-zinc-500 shrink-0">ID</span>
            <span className="min-w-0 break-all font-mono text-[11px] text-zinc-300">{incident.id}</span>
            <button
              onClick={copyTrackingId}
              className="shrink-0 text-zinc-500 transition-colors hover:text-emerald-400"
              title="Copiar código"
            >
              {copiedId ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Status steps */}
        <Card className="mb-6 border-zinc-800 bg-zinc-900/40 backdrop-blur-sm shadow-xl shadow-black/40">
          <CardHeader>
            <CardTitle className="text-sm font-bold text-zinc-200 flex items-center gap-2">
              <Clock className="h-4 w-4 text-indigo-400" />
              {statusLabels[incident.atencion ?? "pendiente"]}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="relative">
              <div className="absolute left-[11px] top-2 bottom-2 w-0.5 bg-zinc-800" />
              <div className="space-y-5 md:space-y-6">
                {statusSteps.map((step, idx) => (
                  <div key={idx} className="relative flex items-start gap-4">
                    <div
                      className={`relative z-10 h-6 w-6 rounded-full flex items-center justify-center border ${
                        step.done
                          ? "bg-emerald-500/20 border-emerald-500 text-emerald-400"
                          : "bg-zinc-800 border-zinc-700 text-zinc-600"
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <span className="text-[10px]">{idx + 1}</span>
                      )}
                    </div>
                    <div className="min-w-0 pt-0.5">
                      <p className={`text-sm font-semibold ${step.done ? "text-zinc-200" : "text-zinc-500"}`}>
                        {step.label}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Incident detail */}
        <Card className="mb-6 border-zinc-800 bg-zinc-900/40 backdrop-blur-sm shadow-xl shadow-black/40">
          <CardHeader>
            <CardTitle className="text-sm font-bold text-zinc-200 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-indigo-400" />
              Detalle del incidente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-zinc-500 uppercase tracking-wider text-[10px]">Tipo</p>
                <p className="text-zinc-200 font-semibold">
                  {INCIDENT_TYPE_LABELS[incident.tipo] ?? incident.tipo}
                </p>
              </div>
              <div>
                <p className="text-zinc-500 uppercase tracking-wider text-[10px]">Severidad</p>
                <Badge className={`text-[10px] ${severityColor[incident.severidad] || severityColor.medium}`}>
                  {INCIDENT_SEVERITY_LABELS[incident.severidad] ?? incident.severidad}
                </Badge>
              </div>
              <div>
                <p className="text-zinc-500 uppercase tracking-wider text-[10px]">Ubicación</p>
                <p className="text-zinc-200">{incident.ubicacion}</p>
              </div>
              <div>
                <p className="text-zinc-500 uppercase tracking-wider text-[10px]">Estado</p>
                <p className="text-zinc-200 font-semibold">
                  {statusLabels[incident.atencion ?? "pendiente"]}
                </p>
              </div>
              {incident.personas_afectadas > 0 && (
                <div className="col-span-2">
                  <p className="text-zinc-500 uppercase tracking-wider text-[10px]">Impacto reportado</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-200">
                    <Users className="size-3.5" />
                    {incident.personas_afectadas.toLocaleString("es-AR")} personas afectadas
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Share card */}
        <Card className="mb-6 border-zinc-800 bg-zinc-900/40 backdrop-blur-sm shadow-xl shadow-black/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-bold text-zinc-200 flex items-center gap-2">
              <Share2 className="h-4 w-4 text-emerald-400" />
              Difundir alerta verificada
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-zinc-400">
              Compartí este enlace con vecinos, equipos locales o prensa. La vista previa muestra únicamente datos públicos sin exponer domicilio exacto ni contacto ciudadano.
            </p>
            <ShareAlertBar urlPath={`/seguimiento/${incident.id}`} shareText={shareText} />
          </CardContent>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2">
          <Button asChild className="h-12 w-full">
            <Link href={`/mapa?incidente=${incident.id}`}>Ver foco en el mapa en vivo</Link>
          </Button>
          <Button asChild variant="outline" className="h-12 w-full">
            <Link href="/mapa">Explorar mapa global</Link>
          </Button>
        </div>
      </main>
    </div>
  )
}
