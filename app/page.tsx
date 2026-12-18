import Image from "next/image"
import Link from "next/link"
import { ArrowRight, ArrowUpRight, Map, LocateFixed, ShieldCheck, LogIn, Plus, ClipboardCheck, Radio, Send, Search, Clock, Layers } from "lucide-react"
import Globe from "./globe"
import styles from "./home.module.css"

const pillars = [
  [
    Clock,
    "Visibilidad inmediata donde más urge",
    "Cada alerta ubica el foco de riesgo en el mapa operativo al instante, evitando que calles anegadas, crecidas, incendios o zonas aisladas queden invisibles en los minutos críticos.",
  ],
  [
    Layers,
    "Coordinación real de recursos",
    "El centro de control prioriza por gravedad, asigna unidades disponibles y registra confirmaciones explícitas de llegada y liberación en campo, sin cierres automáticos ni datos ficticios.",
  ],
  [
    ShieldCheck,
    "Privacidad ciudadana y trazabilidad",
    "Cualquier persona puede alertar en segundos sin exponer su domicilio exacto ni su contacto en público, con seguimiento abierto del estado de atención y respaldo verificable.",
  ],
] as const

const steps = [
  [
    LocateFixed,
    "Ubicá el foco de riesgo",
    "Marcá el punto exacto en el mapa, buscá una dirección o activá el GPS. Cuanto más precisa es la ubicación, más rápido se identifica la zona afectada.",
  ],
  [
    Send,
    "Describí la emergencia",
    "Indicá si se trata de una inundación, incendio, tormenta, accidente u otra situación crítica, su gravedad y referencias útiles para el acceso de los equipos.",
  ],
  [
    ClipboardCheck,
    "Seguí la respuesta en vivo",
    "Recibís un código único para verificar si tu alerta fue tomada, si hay recursos despachados en camino o cuándo finalizó la atención.",
  ],
] as const

const questions = [
  [
    "¿Por qué existe Zntinel y qué problema resuelve?",
    "En inundaciones, crecidas de ríos, incendios o temporales severos, los primeros minutos son determinantes, pero la información suele quedar dispersa en redes, mensajes sueltos o líneas saturadas. Zntinel centraliza reportes ciudadanos y alertas detectadas en un mapa operativo en tiempo real para ayudar a los equipos a ver antes dónde está la urgencia y coordinar respuesta.",
  ],
  [
    "¿Qué emergencias puedo reportar?",
    "Podés alertar sobre inundaciones, desbordes, incendios, tormentas severas, accidentes, hechos de violencia, saqueos u otras situaciones de riesgo desde cualquier lugar del mundo, marcando el punto en el mapa, buscando una dirección o usando GPS.",
  ],
  [
    "¿Quién ve mi ubicación y mis datos?",
    "El punto exacto que marcás solo lo recibe el equipo operativo para orientar la asistencia. En el mapa ciudadano y en el seguimiento público se muestra únicamente una zona aproximada. Tu correo es opcional y nunca se publica.",
  ],
  [
    "¿Zntinel reemplaza a los servicios de emergencia o garantiza ayuda inmediata?",
    "No reemplaza a los servicios oficiales de emergencia. El código confirma que tu reporte quedó registrado y visible para evaluación y asignación de recursos. Ante peligro inmediato de vida, llamá siempre al servicio oficial de emergencias de tu país (911, 112 o línea local de bomberos y defensa civil).",
  ],
  [
    "¿Cómo se asegura que el estado de atención sea real?",
    "En Zntinel ningún incidente se cierra por temporizador ni se liberan unidades de forma automática: cada despacho, llegada y finalización requiere confirmación explícita del equipo operativo, con trazabilidad auditable cuando los servicios de verificación están activos.",
  ],
] as const

const wrap = "mx-auto w-[90%] max-w-[1280px]"
const primary = "inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-gradient-to-b from-[#f2223c] to-[#cc0323] px-5 font-semibold text-white shadow-[0_6px_18px_#d90b2933,inset_0_1px_2px_#ffffff55] transition hover:brightness-110"
const secondary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#2c343c] bg-[#161c22] px-5 font-medium shadow-sm transition hover:border-slate-400"

export default function Home() {
  return <div className="bg-[#080b0d] text-zinc-50 [color-scheme:dark]">
    <header className="sticky top-0 z-30 border-b border-[#2c343c]/80 bg-[#0b0e11]/90 backdrop-blur-lg">
      <nav className={wrap + " flex h-[76px] items-center gap-4 text-sm sm:h-[88px]"}>
        <a href="#" aria-label="Inicio" className="mr-auto min-w-0"><Image src="/zntinel-logo-trimmed.png" alt="Zntinel" width={382} height={141} priority className="w-36 sm:w-[180px]" /></a>
        <div className="mr-2 hidden gap-[18px] font-medium text-slate-300 lg:flex min-[1121px]:mr-4 min-[1121px]:gap-7">
          <a className="hover:text-rose-400" href="#mision">Por qué Zntinel</a>
          <Link className="hover:text-rose-400" href="/situacion">Situación regional</Link>
          <a className="hover:text-rose-400" href="#como-funciona">Cómo funciona</a>
          <a className="hover:text-rose-400" href="#seguimiento">Seguimiento</a>
          <a className="hover:text-rose-400" href="#preguntas">Preguntas</a>
        </div>
        <Link href="/panel" className="flex min-h-11 items-center gap-2 font-medium hover:text-rose-400"><LogIn size={17} />Ingresar</Link>
        <Link href="/mapa" className={primary + " min-h-11 max-sm:!hidden"}>Mapa en vivo <ArrowUpRight size={16}/></Link>
      </nav>
    </header>
    <main>
      <section className={styles.hero}>
        <div className={wrap + " grid items-center gap-7 py-7 sm:gap-10 sm:py-12 lg:min-h-[min(82svh,880px)] lg:grid-cols-[1fr_1fr] lg:gap-x-4 lg:gap-y-14 lg:pt-20 lg:pb-10"}>
          <div className="mx-auto max-w-xl text-center lg:mx-0 lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#2c343c] bg-[#161c22] px-4 py-2 text-xs font-medium shadow-sm sm:text-sm">
              <Radio size={16} className="shrink-0 text-[#ff5064]" /> Alerta temprana y coordinación ante emergencias
            </p>
            <h1 className="mt-6 text-[clamp(2.45rem,5.2vw,5rem)] leading-[1.03] font-bold tracking-[-0.055em]">
              En una emergencia,<br/>cada minuto <span className="text-[#ff364e]">salva vidas.</span>
            </h1>
            <p className="mt-4 sm:mt-6 max-w-lg text-base leading-relaxed text-slate-300 sm:text-xl max-lg:mx-auto">
              Zntinel convierte alertas ciudadanas y señales dispersas en un mapa operativo en tiempo real, para que los equipos de respuesta vean antes dónde golpeó una inundación, un incendio o una tormenta y coordinen ayuda sin perder tiempo.
            </p>
            <div className="mt-5 sm:mt-8 flex flex-wrap justify-center gap-3 text-[15px] lg:justify-start">
              <Link href="/reportar" className={primary + " min-h-14 max-sm:w-full"}>Reportar emergencia <ArrowRight size={19}/></Link>
              <Link href="/mapa" className={secondary + " min-h-14 max-sm:w-full"}><Map size={18}/>Ver mapa en vivo</Link>
            </div>
            <p className="mt-4 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-400 lg:justify-start">
              <ShieldCheck size={17} className="shrink-0" />Sin registro previo. Tu ubicación exacta solo la ve el equipo operativo.
            </p>
          </div>
          <Globe />
        </div>
      </section>

      <section id="mision" className="scroll-mt-20 sm:scroll-mt-24 border-t border-[#2c343c] bg-[#0a0e12] py-20">
        <div className={wrap}>
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#ff5064]">Por qué se creó Zntinel</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
              Cuando llega una crisis, ver a tiempo es la primera línea de defensa.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-300 sm:text-lg">
              Ante inundaciones repentinas, crecidas de ríos, incendios o temporales, los pedidos de auxilio suelen quedar fragmentados en redes sociales, mensajes sueltos o líneas colapsadas. Zntinel nace para ordenar esa información crítica, dar visibilidad inmediata a los focos de peligro y acompañar la coordinación real de recursos en cualquier territorio.
            </p>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {pillars.map(([Icon, title, text]) => (
              <article key={title} className="rounded-2xl border border-[#2c343c] bg-[#0f1419] p-6">
                <div className="inline-flex size-11 items-center justify-center rounded-xl border border-[#ff5064]/30 bg-[#ff364e]/10 text-[#ff5064]">
                  <Icon size={22} />
                </div>
                <h3 className="mt-5 text-xl font-semibold tracking-tight text-white">{title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-[15px]">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="como-funciona" className="scroll-mt-20 sm:scroll-mt-24 border-y border-[#2c343c] bg-[#0d1014] py-20">
        <div className={wrap}>
          <div className="max-w-2xl">
            <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Cómo funciona</h2>
            <p className="mt-3 text-base leading-relaxed text-slate-300 sm:text-lg">
              En tres pasos simples desde tu celular, lo que ves en la calle se convierte en información accionable para el centro de control.
            </p>
          </div>
          <div className="mt-12 grid gap-10 md:grid-cols-3">
            {steps.map(([Icon, title, text], i) => <article key={title}>
              <div className="flex items-center gap-4 text-[#ff5064]"><Icon size={26}/><div className="h-px flex-1 bg-[#303942]"/><span className="font-mono text-sm">0{i+1}</span></div>
              <h3 className="mt-5 text-2xl font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-300">{text}</p>
            </article>)}
          </div>
        </div>
      </section>
      <section id="seguimiento" className="scroll-mt-20 sm:scroll-mt-24 border-b border-[#252b30] bg-[#121921] py-14 text-white">
        <div className={wrap + " grid items-center gap-6 lg:grid-cols-2"}>
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">¿Ya enviaste una alerta?</h2>
            <p className="mt-2 text-slate-300">Ingresá tu código de seguimiento para ver si ya hay recursos asignados o cómo avanza la atención.</p>
          </div>
          <form action="/consultar" className="flex flex-wrap gap-2">
            <input className="h-13 min-w-0 flex-[1_1_240px] rounded-xl border border-slate-700 bg-[#080b0d] px-4 text-white placeholder:text-slate-400 focus:outline-sky-400" aria-label="Código de seguimiento" name="codigo" placeholder="Código de seguimiento" required pattern="\s*[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\s*" title="Pegá el código completo de 36 caracteres, con guiones."/>
            <button className={primary + " max-sm:w-full"}><Search size={18}/>Consultar</button>
          </form>
        </div>
      </section>
      <section id="preguntas" className={wrap + " grid scroll-mt-20 sm:scroll-mt-24 gap-10 py-20 lg:grid-cols-[2fr_3fr]"}>
        <div>
          <h2 className="text-4xl font-semibold tracking-tight">Preguntas frecuentes</h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            Información clara sobre alcance, privacidad ciudadana y cómo se coordina cada emergencia.
          </p>
        </div>
        <div>{questions.map(([q,a]) => <details key={q} className="group border-b border-[#2c343c]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-lg font-medium">{q}<Plus className="size-5 shrink-0 text-[#ff5064] transition group-open:rotate-45"/></summary>
          <p className="pb-5 leading-relaxed text-slate-300">{a}</p>
        </details>)}</div>
      </section>
    </main>
    <footer className={wrap + " flex flex-wrap items-center justify-between gap-5 border-t border-[#2c343c] py-8 text-sm text-slate-300"}>
      <span>Zntinel · Alerta temprana y coordinación de emergencias</span>
      <div className="flex flex-wrap items-center gap-5">
        <Link className="hover:text-white" href="/mapa">Mapa ciudadano</Link>
        <Link className="hover:text-white" href="/auditoria">Auditoría</Link>
        <Link className="hover:text-white" href="/panel">Acceso del equipo ↗</Link>
      </div>
    </footer>
  </div>
}
