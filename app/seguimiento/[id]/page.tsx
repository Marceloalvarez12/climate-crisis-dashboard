import type { Metadata } from "next"
import { hasDatabaseConfig } from "@/lib/db"
import { IncidentService } from "@/lib/services/incident-service"
import { PUBLIC_APP_URL, toPublicShareIncident } from "@/lib/public-incident"
import { SeguimientoClient } from "./seguimiento-client"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

  if (validUuid && hasDatabaseConfig()) {
    try {
      const raw = await IncidentService.findById(id)
      const item = raw ? toPublicShareIncident(raw) : null
      if (item) {
        const affectedPart =
          item.personasAfectadas > 0
            ? ` · ${item.personasAfectadas.toLocaleString("es-AR")} personas afectadas`
            : ""
        const title = `${item.tipoLabel} (${item.severidadLabel}) — ${item.ubicacion}`
        const description = `${item.fuenteLabel} en Zntinel${affectedPart}. ${
          item.resumen || "Consultá el estado de atención y el mapa de emergencias en tiempo real."
        }`.slice(0, 200)
        const url = `${PUBLIC_APP_URL}/seguimiento/${item.id}`

        return {
          title,
          description,
          openGraph: {
            title,
            description,
            url,
            siteName: "Zntinel",
            locale: "es_AR",
            type: "article",
          },
          twitter: {
            card: "summary_large_image",
            title,
            description,
          },
        }
      }
    } catch {
      // Si la base no responde durante una previsualización, devolvemos metadatos generales seguros.
    }
  }

  return {
    title: "Seguimiento público de alerta",
    description: "Consultá el estado de atención de reportes ciudadanos y alertas verificadas en Zntinel.",
  }
}

export default async function SeguimientoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <SeguimientoClient id={id} />
}
