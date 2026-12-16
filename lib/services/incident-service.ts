import { getDb, type ListIncidentsOptions } from "@/lib/db"
import { CONFIG } from "@/lib/config"
import { getConfigNumber } from "@/lib/services/config-service"
import { isNonReportIncident, type DbIncident } from "@/lib/types"

export class IncidentService {
  static async getActiveIncidents(opts: Omit<ListIncidentsOptions, "estado" | "onlyReports"> = {}): Promise<DbIncident[]> {
    const db = await getDb()
    const data = await db.listIncidents({
      ...opts,
      estado: "activo",
      onlyReports: true,
      limit: opts.limit ?? CONFIG.INCIDENTS.MAX_ACTIVE,
    })
    return data.filter(i => !isNonReportIncident(i))
  }

  static async getAttendedIncidents(opts: Omit<ListIncidentsOptions, "estado" | "onlyReports"> = {}): Promise<DbIncident[]> {
    const db = await getDb()
    const data = await db.listIncidents({
      ...opts,
      estado: "atendido",
      onlyReports: true,
      limit: opts.limit ?? CONFIG.INCIDENTS.MAX_HISTORY,
    })
    return data.filter(i => !isNonReportIncident(i))
  }

  static async countByFilter(opts: Omit<ListIncidentsOptions, "limit" | "offset" | "sortBy" | "onlyReports"> = {}): Promise<number> {
    const db = await getDb()
    return db.countIncidents({ ...opts, onlyReports: true })
  }

  static async countActive(): Promise<number> {
    return this.countByFilter({ estado: "activo" })
  }

  static async maxActiveLimit(): Promise<number> {
    return getConfigNumber("max_active_incidents", CONFIG.INCIDENTS.MAX_ACTIVE)
  }

  static async findByLocation(ubicacion: string): Promise<DbIncident | null> {
    const db = await getDb()
    const found = await db.findIncidentByUbicacion(ubicacion)
    return found && !isNonReportIncident(found) ? found : null
  }

  static async findById(id: string): Promise<DbIncident | null> {
    const db = await getDb()
    return db.findIncidentById(id)
  }

  static async create(incident: Omit<DbIncident, "id" | "created_at" | "updated_at"> & { id?: string }): Promise<DbIncident> {
    const db = await getDb()
    const now = new Date().toISOString()
    return db.insertIncident({
      ...incident,
      fuente_detalles: incident.fuente_detalles ?? {},
      created_at: now,
      updated_at: now,
    })
  }

  static async update(id: string, updates: Partial<DbIncident>): Promise<DbIncident> {
    const db = await getDb()
    const updated = await db.updateIncident(id, { ...updates, updated_at: new Date().toISOString() })
    if (!updated) throw new Error("Failed to update incident: not found")
    return updated
  }

  static async canCreateMore(): Promise<boolean> {
    const [count, maxActive] = await Promise.all([this.countActive(), this.maxActiveLimit()])
    return count < maxActive
  }

  static async deleteById(id: string): Promise<void> {
    const db = await getDb()
    await db.deleteIncident(id)
  }

}
