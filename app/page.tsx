import Image from "next/image"
import Link from "next/link"
import { ArrowRight, ArrowUpRight, Map, LocateFixed, ShieldCheck, LogIn, Plus, ClipboardCheck, MapPin, Send, Search } from "lucide-react"
import Globe from "./globe"
import styles from "./home.module.css"

const steps = [
  [LocateFixed, "Marcá el lugar", "Tocá el mapa, buscá una dirección o usá el GPS. Ajustá el marcador hasta ubicar el incidente."],
  [Send, "Contá qué pasó", "Elegí el tipo de incidente y su gravedad. Una esquina o una referencia cercana puede ayudar al equipo a encontrar el lugar."],
  [ClipboardCheck, "Guardá el código", "Cuando enviás el reporte, recibís un enlace para consultar si hay un recurso en camino o si terminó la atención."],
] as const
const questions = [
  ["¿Para qué sirve Zntinel?", "Zntinel conecta los reportes de vecinos con el centro de control. El equipo puede revisar cada incidente, asignar recursos y actualizar el estado de la atención."],
  ["¿Qué puedo reportar?", "Podés informar inundaciones, incendios, tormentas, accidentes, hechos de violencia, saqueos u otros incidentes en San Miguel de Tucumán y alrededores."],
  ["¿Quién ve mi ubicación?", "El equipo operativo recibe el punto que marcás. El mapa y el seguimiento públicos muestran solo una zona aproximada. Tu correo es opcional y no se publica."],
  ["¿Enviar un reporte garantiza que llegue ayuda?", "El código confirma que se guardó tu reporte. El equipo evalúa la situación y decide qué recursos asignar. Si hay peligro inmediato, llamá al servicio local de emergencias."],
]
const wrap = "mx-auto w-[90%] max-w-[1280px]"
const primary = "inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-gradient-to-b from-[#f2223c] to-[#cc0323] px-5 font-semibold text-white shadow-[0_6px_18px_#d90b2933,inset_0_1px_2px_#ffffff55] transition hover:brightness-110"
const secondary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#2c343c] bg-[#161c22] px-5 font-medium shadow-sm transition hover:border-slate-400"

export default function Home() {
  return <div className="bg-[#080b0d] text-zinc-50 [color-scheme:dark]">
    <header className="sticky top-0 z-30 border-b border-[#2c343c]/80 bg-[#0b0e11]/90 backdrop-blur-lg">
      <nav className={wrap + " flex h-[72px] items-center gap-4 text-sm"}>
        <a href="#" aria-label="Inicio" className="mr-auto"><Image src="/zntinel-logo-trimmed.png" alt="Zntinel" width={382} height={141} priority className="w-24 sm:w-30" /></a>
        <div className="mr-4 hidden gap-7 font-medium text-slate-300 lg:flex">
          <a className="hover:text-rose-400" href="#como-funciona">Cómo funciona</a>
          <a className="hover:text-rose-400" href="#seguimiento">Seguimiento</a>
          <a className="hover:text-rose-400" href="#preguntas">Preguntas</a>
        </div>
        <Link href="/panel" className="flex min-h-11 items-center gap-2 font-medium hover:text-rose-400"><LogIn size={17} />Ingresar</Link>
        <Link href="/mapa" className={primary + " min-h-11 max-sm:!hidden"}>Mapa ciudadano <ArrowUpRight size={16}/></Link>
      </nav>
    </header>
    <main>
      <section className={styles.hero}>
        <div className={wrap + " grid items-center gap-7 py-7 sm:gap-10 sm:py-12 lg:min-h-[min(82svh,880px)] lg:grid-cols-[1fr_1fr] lg:gap-x-4 lg:gap-y-14 lg:pt-20 lg:pb-10"}>
          <div className="mx-auto max-w-xl text-center lg:mx-0 lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#2c343c] bg-[#161c22] px-4 py-2 text-xs font-medium shadow-sm sm:text-sm">
              <MapPin size={16} className="text-[#ff5064]" /> San Miguel de Tucumán y alrededores
            </p>
            <h1 className="mt-6 text-[clamp(2.55rem,5.35vw,5.2rem)] leading-[1.02] font-bold tracking-[-0.065em]">
              Reportá lo que<br/>pasa en <span className="text-[#ff364e]">tu zona.</span>
            </h1>
            <p className="mt-4 sm:mt-6 max-w-lg text-base leading-relaxed text-slate-300 sm:text-xl max-lg:mx-auto">
              Zntinel conecta a los vecinos con el centro de control. Marcá un incidente en el mapa y seguí la atención desde tu celular.
            </p>
            <div className="mt-5 sm:mt-8 flex flex-wrap justify-center gap-3 text-[15px] lg:justify-start">
              <Link href="/reportar" className={primary + " min-h-14 max-sm:w-full"}>Reportar incidente <ArrowRight size={19}/></Link>
              <Link href="/mapa" className={secondary + " min-h-14 max-sm:w-full"}><Map size={18}/>Ver mapa</Link>
            </div>
            <p className="mt-4 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-400 lg:justify-start"><ShieldCheck size={17}/>Sin registro. Tu dirección no se publica.</p>
          </div>
          <Globe />
        </div>
      </section>

      <section id="como-funciona" className="scroll-mt-16 border-y border-[#2c343c] bg-[#0d1014] py-20">
        <div className={wrap}>
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Cómo funciona</h2>
          <div className="mt-12 grid gap-10 md:grid-cols-3">
            {steps.map(([Icon, title, text], i) => <article key={title}>
              <div className="flex items-center gap-4 text-[#ff5064]"><Icon size={26}/><div className="h-px flex-1 bg-[#303942]"/><span className="font-mono text-sm">0{i+1}</span></div>
              <h3 className="mt-5 text-2xl font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-300">{text}</p>
            </article>)}
          </div>
        </div>
      </section>
      <section id="seguimiento" className="scroll-mt-16 border-b border-[#252b30] bg-[#121921] py-14 text-white">
        <div className={wrap + " grid items-center gap-6 lg:grid-cols-2"}>
          <div><h2 className="text-3xl font-semibold tracking-tight">¿Ya hiciste un reporte?</h2><p className="mt-2 text-slate-300">Ingresá el código que recibiste al enviarlo.</p></div>
          <form action="/consultar" className="flex flex-wrap gap-2">
            <input className="h-13 min-w-0 flex-[1_1_240px] rounded-xl border border-slate-700 bg-[#080b0d] px-4 text-white placeholder:text-slate-400 focus:outline-sky-400" aria-label="Código de seguimiento" name="codigo" placeholder="Código de seguimiento" required pattern="\s*[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\s*" title="Pegá el código completo de 36 caracteres, con guiones."/>
            <button className={primary + " max-sm:w-full"}><Search size={18}/>Consultar</button>
          </form>
        </div>
      </section>
      <section id="preguntas" className={wrap + " grid scroll-mt-16 gap-10 py-20 lg:grid-cols-[2fr_3fr]"}>
        <h2 className="text-4xl font-semibold tracking-tight">Preguntas frecuentes</h2>
        <div>{questions.map(([q,a]) => <details key={q} className="group border-b border-[#2c343c]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-lg font-medium">{q}<Plus className="size-5 shrink-0 text-[#ff5064] transition group-open:rotate-45"/></summary>
          <p className="pb-5 leading-relaxed text-slate-300">{a}</p>
        </details>)}</div>
      </section>
    </main>
    <footer className={wrap + " flex flex-wrap justify-between gap-5 border-t border-[#2c343c] py-8 text-sm text-slate-300"}>
      <span>Zntinel · Tucumán, Argentina</span><Link href="/panel">Acceso del equipo ↗</Link>
    </footer>
  </div>
}
