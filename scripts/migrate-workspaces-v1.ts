/**
 * Apply 0015 DDL then backfill Personal/Team + org_memberships.
 * Usage: npx tsx scripts/migrate-workspaces-v1.ts
 */
import "./guard-backfill.mjs";
import "dotenv/config";
import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync } from "fs";
import { join } from "path";

async function main() {
  const { db } = await import("../src/db");
  const { sql } = await import("drizzle-orm");

  const ddl = readFileSync(
    join(process.cwd(), "drizzle/0015_workspaces_v1.sql"),
    "utf8"
  );
  await db.execute(sql.raw(ddl));
  console.log("DDL 0015_workspaces_v1 applied");

  const { runWorkspacesV1Migration } = await import(
    "../src/lib/workspace-migrate"
  );
  const report = await runWorkspacesV1Migration();
  console.log("=== Workspaces v1 migration report ===");
  console.log(JSON.stringify(report, null, 2));
  if (report.invariantViolations.length > 0) {
    console.error("INVARIANT VIOLATIONS — fix before shipping");
    process.exit(1);
  }
  if (report.visibleSessionDeltas.length > 0) {
    console.warn(
      `WARNING: ${report.visibleSessionDeltas.length} users lost visible sessions`
    );
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
