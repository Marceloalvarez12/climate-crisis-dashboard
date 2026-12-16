import { ImageResponse } from "next/og"
import { getDb, hasDatabaseConfig } from "@/lib/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const alt = "Zntinel — Alerta temprana y coordinación de emergencias en tiempo real"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function OpenGraphImage() {
  let activeCount: number | null = null
  let totalAffected = 0

  if (hasDatabaseConfig()) {
    try {
      const db = await getDb()
      const [count, topAffected] = await Promise.all([
        db.countIncidents({ estado: "activo", onlyReports: true }),
        db.listIncidents({ estado: "activo", onlyReports: true, sortBy: "affected", limit: 200 }),
      ])
      activeCount = count
      totalAffected = topAffected.reduce((sum, item) => sum + (Number(item.personas_afectadas) || 0), 0)
    } catch {
      activeCount = null
    }
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          backgroundColor: "#080b0d",
          backgroundImage:
            "radial-gradient(circle at 85% 18%, rgba(255, 54, 78, 0.24), transparent 48%), radial-gradient(circle at 12% 88%, rgba(56, 189, 248, 0.16), transparent 45%)",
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
              backgroundColor: "#141a21",
              border: "1px solid #2c343c",
              fontSize: "20px",
              fontWeight: 600,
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
            <span>ZNTINEL · MAPA DE EMERGENCIAS EN TIEMPO REAL</span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: "10px",
              backgroundColor: "rgba(245, 158, 11, 0.14)",
              border: "1px solid rgba(245, 158, 11, 0.4)",
              color: "#fcd34d",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            Monitoreo El Niño · LatAm
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "980px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "66px",
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: "-0.03em",
            }}
          >
            <span>En una emergencia,</span>
            <span style={{ color: "#ff445b" }}>cada minuto salva vidas.</span>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#cbd5e1",
              maxWidth: "900px",
            }}
          >
            Reportes ciudadanos, alertas oficiales verificadas y coordinación operativa abierta para inundaciones, incendios y tormentas.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: "16px" }}>
            {activeCount !== null && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "12px 22px",
                  borderRadius: "14px",
                  backgroundColor: "#11171e",
                  border: "1px solid #2b3540",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#f8fafc",
                }}
              >
                <div
                  style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "999px",
                    backgroundColor: "#34d399",
                  }}
                />
                <span>{activeCount} alertas activas</span>
              </div>
            )}
            {totalAffected > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "12px 22px",
                  borderRadius: "14px",
                  backgroundColor: "rgba(244, 63, 94, 0.16)",
                  border: "1px solid rgba(244, 63, 94, 0.45)",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#fecdd3",
                }}
              >
                <span>{totalAffected.toLocaleString("es-AR")} personas afectadas</span>
              </div>
            )}
          </div>

          <div style={{ display: "flex", fontSize: "20px", color: "#94a3b8", fontWeight: 500 }}>
            Sin registro previo · Privacidad ciudadana
          </div>
        </div>
      </div>
    ),
    size,
  )
}
