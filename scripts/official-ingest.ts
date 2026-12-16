import { loadEnvConfig } from "@next/env"
import { getDb } from "../lib/db"
import { getPool } from "../lib/postgres"
import { runOfficialIngest } from "../lib/services/official-ingest-service"

loadEnvConfig(process.cwd())

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  const result = await runOfficialIngest({ dryRun })
  const activeTotal = dryRun ? null : await (await getDb()).countIncidents({ estado: "activo", onlyReports: true })
  console.log(JSON.stringify({ ...result, activeTotal }, null, 2))
}

main()
  .catch((error: unknown) => {
    console.error("Falló la sincronización oficial:", error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
  .finally(async () => {
    if (process.env.DATABASE_URL) await getPool().end()
  })
