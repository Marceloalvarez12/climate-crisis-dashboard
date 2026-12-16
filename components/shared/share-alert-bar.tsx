"use client"

import { useEffect, useState } from "react"
import { Check, Copy, MessageCircle, Share2 } from "lucide-react"
import { toast } from "sonner"
import {
  PUBLIC_APP_URL,
  buildWhatsAppShareUrl,
  buildXShareUrl,
} from "@/lib/public-incident"

interface ShareAlertBarProps {
  urlPath: string
  shareText: string
  compact?: boolean
}

export function ShareAlertBar({ urlPath, shareText, compact = false }: ShareAlertBarProps) {
  const [origin, setOrigin] = useState(PUBLIC_APP_URL)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const fullUrl = urlPath.startsWith("http")
    ? urlPath
    : `${origin.replace(/\/+$/, "")}/${urlPath.replace(/^\/+/, "")}`

  const whatsappHref = buildWhatsAppShareUrl(shareText, fullUrl)
  const xHref = buildXShareUrl(shareText, fullUrl)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl)
      setCopied(true)
      toast.success("Enlace copiado para compartir")
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("No se pudo copiar automáticamente")
    }
  }

  const baseClass = compact
    ? "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
    : "inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm"

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Compartir alerta">
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseClass} border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25`}
      >
        <MessageCircle className="size-3.5 shrink-0" />
        <span>WhatsApp</span>
      </a>
      <a
        href={xHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`${baseClass} border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-500 hover:text-white`}
      >
        <Share2 className="size-3.5 shrink-0" />
        <span>Publicar en X</span>
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className={`${baseClass} border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20`}
      >
        {copied ? <Check className="size-3.5 shrink-0 text-emerald-300" /> : <Copy className="size-3.5 shrink-0" />}
        <span>{copied ? "Copiado" : compact ? "Enlace" : "Copiar enlace"}</span>
      </button>
    </div>
  )
}
