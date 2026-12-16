"use client"

import { useEffect, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { CheckCircle2, Copy, LocateFixed, MapPin, Search, Send } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { ShareAlertBar } from "@/components/shared/share-alert-bar"
import { Button } from "@/components/ui/button"
import { useLocation } from "@/components/reportar/use-location"
import { buildIncidentShareText } from "@/lib/public-incident"
import { inReportArea } from "@/lib/report-area"
import type { CitizenReport } from "@/lib/types"

const Picker = dynamic(() => import("@/components/reportar/location-picker-map").then(m => m.LocationPickerMap), { ssr: false })
const field = "mt-1.5 min-h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base text-white placeholder:text-zinc-500 focus:outline-2 focus:outline-sky-400"
const panel = "min-w-0 space-y-4 rounded-2xl border border-zinc-800 bg-[#10151c] p-4 sm:p-6"

export default function ReportarPage() {
  const { point, choose, locate, busy, message, outside } = useLocation()
  const [address, setAddress] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<{
    id: string
    mail?: string
    tipo: CitizenReport["tipo"]
    severidad: CitizenReport["severidad"]
    personasAfectadas: number
  }>()
  const [copy, setCopy] = useState("Copiar enlace")

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("report-point")
      sessionStorage.removeItem("report-point")
      if (!saved) return
      const value = JSON.parse(saved)
      if (inReportArea(value)) choose({ lat: value.lat, lng: value.lng, nombre: "Punto marcado en el mapa" })
    } catch { /* El mapa sigue disponible si el navegador bloquea el almacenamiento. */ }
    // Solo se consume el punto al entrar desde el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || sending) return
    if (!point || outside) {
      setError("Confirmá el lugar en el mapa antes de enviar.")
      document.getElementById("ubicacion")?.focus()
      return
    }
    const form = new FormData(event.currentTarget)
    const payload: CitizenReport = {
      lat: point.lat, lng: point.lng, ubicacion: point.nombre.slice(0, 200),
      tipo: form.get("tipo") as CitizenReport["tipo"],
      severidad: form.get("severidad") as CitizenReport["severidad"],
      personasAfectadas: Number(form.get("personasAfectadas")),
      descripcion: String(form.get("descripcion")).trim() || undefined,
      contacto: String(form.get("contacto")).trim() || undefined,
    }
    setSending(true)
    setError("")
    try {
      const response = await fetch("/api/public/reportes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok || !data.incident?.id) {
        setError(data.error || "No se pudo confirmar el envío.")
        return
      }
      setResult({
        id: data.incident.id,
        mail: data.mail,
        tipo: payload.tipo,
        severidad: payload.severidad,
        personasAfectadas: Number.isFinite(payload.personasAfectadas) ? Math.max(0, payload.personasAfectadas || 0) : 0,
      })
      window.scrollTo(0, 0)
    } catch {
      setError("No pudimos confirmar el envío. Revisá tu conexión.")
    } finally { setSending(false) }
  }

  const tracking = result ? "/seguimiento/" + result.id : ""
  return (
    <div className="min-h-dvh bg-[#080c11] text-zinc-100">
      <PageHeader title="Reporte ciudadano" backHref="/mapa" backLabel="Volver al mapa" />
      {result ? (
        <main className="mx-auto max-w-lg space-y-5 px-5 py-12 text-center" role="status">
          <CheckCircle2 className="mx-auto size-14 text-emerald-400" />
          <h1 className="text-3xl font-bold">Recibimos tu reporte</h1>
          <p className="text-zinc-300">Guardá el enlace para consultar el estado de la atención sin iniciar sesión.</p>
          <div className={panel}>
            <p className="text-sm text-zinc-400">Código de seguimiento</p>
            <code className="block select-all break-all">{result.id}</code>
            <Button variant="outline" className="h-11 w-full" onClick={async () => {
              try { await navigator.clipboard.writeText(location.origin + tracking); setCopy("Enlace copiado") }
              catch { setCopy("Copiá el código de arriba") }
            }}><Copy />{copy}</Button>
          </div>
          <div className={panel + " text-left"}>
            <p className="text-sm font-semibold text-zinc-200">Difundir alerta con vecinos o equipos cercanos</p>
            <p className="text-xs text-zinc-400">El enlace público muestra solo zona aproximada y nunca publica tu correo ni ubicación exacta.</p>
            <ShareAlertBar
              urlPath={tracking}
              shareText={buildIncidentShareText({
                tipo: result.tipo,
                severidad: result.severidad,
                ubicacion: "Reporte ciudadano · zona aproximada",
                personasAfectadas: result.personasAfectadas,
              })}
            />
          </div>
          {result.mail && <p>{result.mail === "sent" ? "Enviamos el enlace a tu correo." : "No se pudo confirmar el envío del correo. Guardá el código."}</p>}
          <Button asChild className="h-12 w-full"><Link href={tracking}>Ver seguimiento</Link></Button>
          <Link className="block py-3 text-sky-300" href={"/mapa?incidente=" + result.id}>Ver en el mapa</Link>
        </main>
      ) : (
        <main className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-8">
          <h1 className="text-2xl font-bold sm:text-3xl">Reportar un incidente</h1>
          <p className="mb-5 mt-1 text-sm text-zinc-300">Si hay peligro inmediato, llamá al servicio local de emergencias.</p>
          <form onSubmit={submit}>
            <fieldset disabled={sending} className="grid min-w-0 gap-4 md:grid-cols-2">
              <section className={panel}>
                <h2 className="text-lg font-semibold"><span className="mr-2 text-sky-400">1</span>¿Dónde pasó?</h2>
                <Button type="button" variant="outline" className="h-11 w-full" disabled={busy}
                  onClick={() => { setAddress(""); setError(""); void locate() }}>
                  <LocateFixed /> Usar mi ubicación
                </Button>
                <div className="flex items-end gap-2">
                  <label className="min-w-0 flex-1">Buscar dirección
                    <input id="ubicacion" className={field} placeholder="Calle, ciudad o país" maxLength={200} value={address}
                      onChange={e => { setAddress(e.target.value); choose(null); setError("") }}
                      onKeyDown={e => {
                        if (e.key !== "Enter") return
                        e.preventDefault()
                        if (address.trim().length >= 3 && !busy) void locate(address.trim())
                      }} />
                  </label>
                  <Button type="button" className="h-12" aria-label="Buscar dirección" disabled={busy || address.trim().length < 3}
                    onClick={() => { setError(""); void locate(address.trim()) }}><Search /></Button>
                </div>
                <p aria-live="polite" className={message ? "text-sm text-amber-300" : "text-sm text-sky-200"}>
                  {message || (busy ? "Buscando ubicación…" : point ? point.nombre + ". Arrastrá el marcador para ajustar." : "También podés tocar el mapa para marcar el lugar.")}
                </p>
                <div className="h-56 overflow-hidden rounded-xl sm:h-72">
                  <Picker point={point} onChange={value => { setAddress(""); choose(value); setError("") }} />
                </div>
                <p className="flex gap-2 text-sm text-zinc-400"><MapPin className="size-5 shrink-0" />El mapa público solo muestra una zona aproximada.</p>
              </section>
              <section className={panel}>
                <h2 className="text-lg font-semibold"><span className="mr-2 text-sky-400">2</span>¿Qué está pasando?</h2>
                <label className="block">Tipo de incidente
                  <select className={field} id="tipo" name="tipo" required defaultValue="">
                    <option value="" disabled>Elegí una opción</option>
                    <option value="accident">Accidente</option><option value="fire">Incendio</option>
                    <option value="flood">Inundación</option><option value="storm">Tormenta</option>
                    <option value="violence">Violencia</option><option value="looting">Saqueo</option>
                    <option value="general">Otro incidente</option>
                  </select>
                </label>
                <label className="block">Gravedad estimada
                  <select className={field} name="severidad" defaultValue="medium">
                    <option value="low">Baja</option><option value="medium">Media</option>
                    <option value="high">Alta</option><option value="critical">Crítica</option>
                  </select>
                </label>
                <label className="block">Personas afectadas (opcional)
                  <input className={field} name="personasAfectadas" type="number" min="0" max="100000" inputMode="numeric" placeholder="Cantidad aproximada" />
                </label>
                <label className="block">Descripción (opcional)
                  <textarea className={field + " py-3"} name="descripcion" maxLength={500} rows={3} placeholder="Qué ves, una esquina o algún punto de referencia" />
                </label>
                <label className="block">Correo de contacto (opcional)
                  <input className={field} name="contacto" type="email" autoComplete="email" maxLength={200} placeholder="tu@correo.com" />
                  <span className="mt-1 block text-sm text-zinc-400">Tu correo queda asociado al reporte y no se publica.</span>
                </label>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <Button type="submit" disabled={busy || outside || sending} className="h-13 w-full bg-red-600 text-base font-semibold text-white hover:bg-red-700">
                  <Send />{sending ? "Enviando…" : "Enviar reporte"}
                </Button>
              </section>
            </fieldset>
          </form>
        </main>
      )}
    </div>
  )
}
