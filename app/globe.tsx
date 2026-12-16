"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowUpRight, ChevronRight, Pause, Play, RotateCcw, Users } from "lucide-react"
import useSWR from "swr"
import { feeds, type GlobeFeed, type Source } from "@/lib/globe-data"
import styles from "./home.module.css"
import land from "./land.json"

const rad = Math.PI / 180
const start = -58 * rad
// Natural Earth 1:110m. Each latitude ring samples longitudes at equal surface distances.
function vector(lat: number, lng: number) {
  const r = Math.cos(lat * rad)
  return [r * Math.sin(lng * rad), Math.sin(lat * rad), r * Math.cos(lng * rad)]
}
const points = land.flatMap((row, i) => Array.from(row, (bit, j) =>
  bit === "1" ? vector((i - 59) * 1.5, j * 360 / row.length - 180) : null
).filter(p => p !== null))

const sources = Object.keys(feeds) as Source[]
async function load(url: string): Promise<GlobeFeed> {
  const res = await fetch(url)
  if (!res.ok) throw new Error("Sin conexión")
  return res.json()
}

function useFeed(source: Source) {
  return useSWR("/api/public/globo/" + source, load, {
    refreshInterval: source === "local" ? 60000 : 300000, dedupingInterval: 30000,
  })
}

export default function Globe() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const angle = useRef(start)
  const drag = useRef<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [reset, setReset] = useState(0)
  const nasa = useFeed("nasa"), usgs = useFeed("usgs"), gdacs = useFeed("gdacs"), enso = useFeed("enso"), local = useFeed("local")
  const results = { nasa, usgs, gdacs, enso, local }
  const [index, setIndex] = useState(0)
  const [hover, setHover] = useState(false)
  const events = useMemo(() => {
    const data = { nasa: nasa.data, usgs: usgs.data, gdacs: gdacs.data, enso: enso.data, local: local.data }
    return sources.flatMap(source => (data[source]?.events || []).map((event, order) =>
      ({ ...event, source, order, position: vector(event.lat, event.lng) })
    )).sort((a, b) => a.order - b.order)
  }, [nasa.data, usgs.data, gdacs.data, enso.data, local.data])
  const current = events[index % events.length]
  const focus = (i: number) => {
    if (!events.length) return
    const next = i % events.length
    setIndex(next)
    setPaused(true)
    angle.current = events[next].lng * rad
    setReset(n => n + 1)
  }

  useEffect(() => {
    if (paused || hover || events.length < 2) return
    const timer = setInterval(() => {
      if (document.hidden || drag.current !== null) return
      const next = events.findIndex((item, i) => i > index && Math.cos(item.lng * rad - angle.current) > .25)
      setIndex(next >= 0 ? next : Math.max(0, events.findIndex(item => Math.cos(item.lng * rad - angle.current) > .25)))
    }, 6000)
    return () => clearInterval(timer)
  }, [events, index, paused, hover])

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)")
    function sync() { setPaused(reduced.matches) }
    sync()
    reduced.addEventListener("change", sync)
    return () => reduced.removeEventListener("change", sync)
  }, [])

  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext("2d")!
    let frame = 0
    let last = 0
    let visible = false
    function draw(now: number) {
      if (visible && !paused) frame = requestAnimationFrame(draw)
      if (now && now - last < 32) return
      if (last && drag.current === null && !paused && now) angle.current += Math.min(60, now - last) * 0.000095
      last = now
      const cos = Math.cos(angle.current), sin = Math.sin(angle.current)
      ctx.clearRect(0, 0, 1200, 1200)
      ctx.fillStyle = "#bed8ee"
      ctx.beginPath()
      for (const [x, y, z] of points) {
        const depth = z * cos + x * sin
        if (depth < 0.025) continue
        const px = 600 + 599 * (x * cos - z * sin)
        const py = 600 - 599 * y
        const size = 1.4 + depth * 2.65
        ctx.moveTo(px + size, py)
        ctx.arc(px, py, size, 0, 2 * Math.PI)
      }
      ctx.fill()
      // Thin luminous arcs highlight a sample of visible locations, never dispatch routes.
      let arcs = 0
      let previous: [number, number] | undefined
      const occupied = new Set<number>()
      for (const event of events) {
        const [x, y, z] = event.position
        if (z * cos + x * sin < .035) continue
        const px = 600 + 599 * (x * cos - z * sin), py = 600 - 599 * y
        const key = Math.floor(px / 36) * 40 + Math.floor(py / 36)
        if (occupied.has(key) && event !== current) continue
        occupied.add(key)
        const color = feeds[event.source].color
        const phase = paused ? .4 : (now / 2500 + event.order * .37) % 1
        const size = event === current ? 15 : 9
        if (arcs < 4 && event.source !== "local" && previous && Math.abs(px - previous[0]) > 150) {
          ctx.beginPath()
          ctx.moveTo(px, py)
          ctx.quadraticCurveTo((px + previous[0]) / 2, Math.min(py, previous[1]) - 135, ...previous)
          ctx.strokeStyle = color + "55"
          ctx.lineWidth = 2
          ctx.stroke()
          arcs++
        }
        if (event.source !== "local") previous = [px, py]
        ctx.beginPath()
        ctx.arc(px, py, size * (1 + 2.7 * phase), 0, 2 * Math.PI)
        ctx.globalAlpha = .85 * (1 - phase)
        ctx.strokeStyle = color
        ctx.lineWidth = 3
        ctx.stroke()
        ctx.globalAlpha = 1
        for (const [radius, fill] of [[size * 1.9, color + "55"], [size, color], [size * .38, "white"]] as const) {
          ctx.fillStyle = fill
          ctx.beginPath()
          ctx.arc(px, py, radius, 0, 2 * Math.PI)
          ctx.fill()
        }
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      cancelAnimationFrame(frame)
      draw(0)
    })
    observer.observe(el)
    const refresh = () => { if (paused && drag.current !== null) requestAnimationFrame(() => draw(0)) }
    el.addEventListener("pointermove", refresh)
    return () => { observer.disconnect(); cancelAnimationFrame(frame); el.removeEventListener("pointermove", refresh) }
  }, [paused, reset, events, current])

  return <>
    <div className={styles.sphere}>
    <canvas ref={canvas} width={1200} height={1200} aria-label="Globo interactivo de alertas y sensores en tiempo real por fuente."
      className="h-full w-full cursor-grab touch-pan-y rounded-full active:cursor-grabbing"
      onPointerDown={e => { drag.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => {
        if (drag.current === null) return
        angle.current -= (e.clientX - drag.current) * 3 / e.currentTarget.clientWidth
        drag.current = e.clientX
      }}
      onLostPointerCapture={() => { drag.current = null }} />
    {current && <div className={styles.card} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
      <div className="flex items-center gap-1">
        <a key={current.url + current.date} className={styles.reveal + " min-w-0 flex-1 hover:underline"} href={current.url}
          target={current.url.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer">
          <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: feeds[current.source].color }}>
            {feeds[current.source].name} <ArrowUpRight size={14}/>
            <time className="ml-auto font-normal text-slate-300" dateTime={current.date}>
              {new Date(current.date).toLocaleDateString("es-AR", { day: "numeric", month: "short" })}
            </time>
          </span>
          <span className="mt-1 line-clamp-2 text-sm leading-5 font-medium">{current.title}</span>
          {current.impact && (
            <span className={current.affectedPeople
              ? "mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200"
              : "mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400"}>
              <Users size={12} className="shrink-0" />
              <span className="truncate">{current.impact}</span>
            </span>
          )}
        </a>
        <button className="grid h-11 w-8 shrink-0 place-items-center rounded-lg hover:bg-white/10" aria-label="Siguiente evento" onClick={() => focus(index + 1)}><ChevronRight size={18}/></button>
      </div>
    </div>}
    <div className="absolute -bottom-14 max-[601px]:-bottom-28 left-1/2 flex -translate-x-1/2 items-center gap-2 text-sm text-slate-300">
      <button onClick={() => { angle.current = start; setReset(n => n + 1) }}
        className="flex h-11 items-center gap-2 rounded-full px-3 hover:bg-white/10 hover:text-rose-400">
        <RotateCcw size={15} />Centrar
      </button>
      <button className="grid size-11 place-items-center rounded-full hover:bg-white/10 hover:text-rose-400"
        aria-label={paused ? "Reanudar giro" : "Pausar giro"} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </div>
    </div>
    <div className="col-span-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Monitoreo activo por fuente</h2>
        <a href="#seguimiento" className="text-sm text-slate-300 hover:text-white">Consultar mi alerta ↗</a>
      </div>
      <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-white/10 bg-[#0e141b] sm:grid-cols-3 lg:grid-cols-5">
        {sources.map(source => {
          const { name, label, color, period } = feeds[source]
          const { data, error } = results[source]
          const first = events.findIndex(e => e.source === source)
          return <button key={source} disabled={first < 0} onClick={() => focus(first)}
            className="border border-white/5 p-3 text-left enabled:hover:bg-white/5 last:col-span-2 sm:p-5 sm:last:col-span-1"
            title={data ? "Consultado " + new Date(data.updated).toLocaleString("es-AR") : undefined}>
            <span className="flex items-center gap-2 text-xs font-semibold sm:text-sm" style={{ color }}>
              <span className="size-2 rounded-full bg-current shadow-[0_0_10px_currentColor]"/>{name}
            </span>
            <span key={data?.total ?? data?.events.length} className={styles.reveal + " mt-2 block text-3xl font-bold tabular-nums"}>{data ? (data.total ?? data.events.length) : "—"}</span>
            <span className="mt-1 block text-sm">{label}</span>
            <span className="text-xs text-slate-400">{error ? data ? "Sin actualizar" : "No disponible" : data ? period : "Consultando…"}</span>
          </button>
        })}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">Se agrupan puntos cercanos y se muestran hasta 150 reportes priorizados de Zntinel en el globo. Las líneas son ilustrativas. Los sensores y eventos externos son informativos y no generan despachos.</p>
    </div>
  </>
}
