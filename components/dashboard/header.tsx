"use client"

import { useEffect, useState } from "react"
import useSWR from "swr"
import { AlertTriangle, ShieldCheck, ExternalLink, Map, FileWarning, Settings } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { fetcher } from "@/lib/api"
import { logout } from "@/app/login/actions"
import { useStaffAccess } from "@/hooks/use-staff-access"

const NAV_LINKS = [
  { href: "/reportar",  label: "Reporte ciudadano", icon: FileWarning },
  { href: "/mapa",      label: "Mapa público",      icon: Map },
  { href: "/auditoria", label: "Auditoría",         icon: ShieldCheck },
]

export function DashboardHeader() {
  const { isAdmin } = useStaffAccess()
  const [currentTime, setCurrentTime] = useState<Date | null>(null)
  const { data: analytics } = useSWR<{ criticalCount: number; highCount: number }>("/api/analytics", fetcher, { refreshInterval: 10_000 })

  useEffect(() => {
    setCurrentTime(new Date())
    const interval = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(interval)
  }, [])

  const criticalCount = (analytics?.criticalCount ?? 0) + (analytics?.highCount ?? 0)

  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between border-b border-[#252b30] bg-[#0b0e11] px-4 shadow-[0_6px_24px_rgba(0,0,0,.18)]">
      {/* Left: brand */}
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/panel" aria-label="Zntinel, centro de control">
          <Image src="/zntinel-logo-trimmed.png" alt="Zntinel" width={382} height={141} className="h-8 w-auto object-contain sm:h-11" priority />
        </Link>
        <div className="hidden h-6 w-px bg-border sm:block" />
        <div className="hidden leading-tight sm:block">
          <p className="text-[12px] font-semibold tracking-tight text-white">Centro de control</p>
          <p className="text-[10px] text-slate-400">Operaciones en tiempo real</p>
        </div>
      </div>

      {/* Right: status + navigation */}
      <div className="flex items-center gap-2">
        {isAdmin && <Link href="/admin" aria-label="Administración" title="Administración" className="flex h-9 w-9 items-center justify-center gap-2 rounded-md border border-border text-xs text-slate-300 xl:w-auto xl:px-2"><Settings className="h-4 w-4" /><span className="hidden xl:inline">Administración</span></Link>}
        <form action={logout}><button className="rounded-md border border-border px-2 py-1 text-xs text-slate-300">Salir</button></form>
        <nav aria-label="Accesos públicos" className="flex items-center gap-1.5 md:hidden">
          <Link href="/mapa" aria-label="Abrir mapa público" title="Mapa público" className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-secondary/30 text-slate-200 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"><Map className="h-4 w-4" /></Link>
          <Link href="/reportar" aria-label="Hacer un reporte ciudadano" title="Reporte ciudadano" className="flex h-10 items-center gap-1.5 rounded-md border border-sky-400/30 bg-sky-400/10 px-3 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-400/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"><FileWarning className="h-4 w-4" /><span className="hidden min-[380px]:inline">Reportar</span></Link>
        </nav>
        {criticalCount > 0 && (
          <span className="hidden h-7 items-center gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-2.5 font-mono text-[10px] font-semibold text-red-400 md:flex">
            <AlertTriangle className="h-3 w-3" />
            {criticalCount} PRIORITARIOS
          </span>
        )}

        <nav className="hidden items-center rounded-md border border-border bg-secondary/30 p-0.5 md:flex">
          {NAV_LINKS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              target="_blank"
              className="group flex h-6 items-center gap-1.5 rounded px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Icon className="h-3 w-3" />
              {label}
              <ExternalLink className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover:opacity-50" />
            </Link>
          ))}
        </nav>

        {currentTime && (
          <div className="hidden h-7 items-center gap-1.5 rounded-md border border-border bg-secondary/30 px-2.5 font-mono text-[10px] tabular-nums text-foreground/80 lg:flex">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
            {currentTime.toLocaleString("es-AR", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
            })}
          </div>
        )}
      </div>
    </header>
  )
}
