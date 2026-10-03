/**
 * Run after drizzle migrate 0014 — backfill controller + repair roles.
 * Usage: npx tsx scripts/migrate-control-v2.ts
 */
import "./guard-backfill.mjs";
import "dotenv/config";
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { runControlV2Migration } = await import(
    "../src/lib/session-control-migrate"
  );
  const report = await runControlV2Migration();
  console.log("=== Control v2 migration report ===");
  console.log(`repairedOwners: ${report.repairedOwners}`);
  console.log(`repairedRoles: ${report.repairedRoles}`);
  console.log(`controllersBackfilled: ${report.controllersBackfilled}`);
  console.log(`skippedRoleRepairs: ${report.skippedRoleRepairs.length}`);
  if (report.skippedRoleRepairs.length > 0) {
    for (const skip of report.skippedRoleRepairs) {
      console.log(
        `  - session=${skip.sessionId} user=${skip.userId} event=${skip.eventId}: ${skip.reason}`
      );
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
