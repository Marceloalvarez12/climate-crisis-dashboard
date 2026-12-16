import { ImageResponse } from "next/og"
import { hasDatabaseConfig } from "@/lib/db"
import { IncidentService } from "@/lib/services/incident-service"
import { toPublicShareIncident } from "@/lib/public-incident"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const alt = "Alerta de emergencia en Zntinel"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

const SEVERITY_STYLES: Record<string, { bg: string; border: string; text: string; glow: string }> = {
  critical: {
    bg: "rgba(244, 63, 94, 0.2)",
    border: "rgba(251, 113, 133, 0.6)",
    text: "#fecdd3",
    glow: "rgba(244, 63, 94, 0.28)",
  },
  high: {
    bg: "rgba(249, 115, 22, 0.2)",
    border: "rgba(251, 146, 60, 0.6)",
    text: "#fed7aa",
    glow: "rgba(249, 115, 22, 0.24)",
  },
  medium: {
    bg: "rgba(234, 179, 8, 0.18)",
    border: "rgba(250, 204, 21, 0.55)",
    text: "#fef08a",
    glow: "rgba(234, 179, 8, 0.2)",
  },
  low: {
    bg: "rgba(16, 185, 129, 0.18)",
    border: "rgba(52, 211, 153, 0.55)",
    text: "#a7f3d0",
    glow: "rgba(16, 185, 129, 0.2)",
  },
}

export default async function IncidentOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

  let item = null
  if (validUuid && hasDatabaseConfig()) {
    try {
      const raw = await IncidentService.findById(id)
      if (raw) item = toPublicShareIncident(raw)
    } catch {
      item = null
    }
  }

  const sevStyle = SEVERITY_STYLES[item?.severidad ?? "high"] ?? SEVERITY_STYLES.high
  const headline = item
    ? `${item.tipoLabel} · ${item.ubicacion.slice(0, 88)}${item.ubicacion.length > 88 ? "…" : ""}`
    : "Seguimiento público de alerta · Zntinel"
  const subtitle = item?.resumen
    ? `${item.resumen.slice(0, 155)}${item.resumen.length > 155 ? "…" : ""}`
    : item
      ? "Alerta registrada en el mapa operativo de Zntinel. Consultá el estado de atención y focos cercanos en vivo."
      : "Consultá el estado de atención de reportes ciudadanos y alertas verificadas en tiempo real."

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "54px 64px",
          backgroundColor: "#080b0d",
          backgroundImage: `radial-gradient(circle at 86% 16%, ${sevStyle.glow}, transparent 50%), radial-gradient(circle at 12% 90%, rgba(56, 189, 248, 0.14), transparent 45%)`,
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 20px",
              borderRadius: "999px",
              backgroundColor: "#131920",
              border: "1px solid #2c343c",
              fontSize: "20px",
              fontWeight: 700,
              color: "#e2e8f0",
            }}
          >
            <div
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: "#ff364e",
              }}
            />
            <span>ZNTINEL · {(item?.fuenteLabel ?? "ALERTA TEMPRANA").toUpperCase()}</span>
          </div>

          {item && (
            <div
              style={{
                display: "flex",
                padding: "10px 22px",
                borderRadius: "999px",
                backgroundColor: sevStyle.bg,
                border: `1px solid ${sevStyle.border}`,
                color: sevStyle.text,
                fontSize: "20px",
                fontWeight: 800,
                letterSpacing: "0.04em",
              }}
            >
              GRAVEDAD {item.severidadLabel.toUpperCase()}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "1050px" }}>
          <div
            style={{
              display: "flex",
              fontSize: headline.length > 58 ? "48px" : "56px",
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.025em",
              color: "#ffffff",
            }}
          >
            {headline}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#cbd5e1",
              maxWidth: "980px",
            }}
          >
            {subtitle}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: "14px", flexWrap: "wrap" }}>
            {item && item.personasAfectadas > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "12px 22px",
                  borderRadius: "14px",
                  backgroundColor: "rgba(244, 63, 94, 0.18)",
                  border: "1px solid rgba(251, 113, 133, 0.5)",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#fecdd3",
                }}
              >
                {item.personasAfectadas.toLocaleString("es-AR")} personas afectadas
              </div>
            )}

            {item && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "12px 20px",
                  borderRadius: "14px",
                  backgroundColor: "#11171e",
                  border: "1px solid #2b3540",
                  fontSize: "21px",
                  fontWeight: 600,
                  color: "#e2e8f0",
                }}
              >
                <div
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "999px",
                    backgroundColor: item.estado === "atendido" ? "#38bdf8" : "#34d399",
                  }}
                />
                <span>{item.estado === "atendido" ? "Atención finalizada" : "Alerta activa en monitoreo"}</span>
              </div>
            )}

            {item && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "12px 20px",
                  borderRadius: "14px",
                  backgroundColor: "#11171e",
                  border: "1px solid #2b3540",
                  fontSize: "20px",
                  color: "#94a3b8",
                }}
              >
                Zona {item.latitud.toFixed(2)}°, {item.longitud.toFixed(2)}°
              </div>
            )}
          </div>

          <div style={{ display: "flex", fontSize: "20px", color: "#94a3b8", fontWeight: 600 }}>
            zntinel · mapa en vivo
          </div>
        </div>
      </div>
    ),
    size,
  )
}
