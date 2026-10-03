import { describeUrl, prepareLocalDatabaseUrl, printTarget } from "./db-target.mjs";

prepareLocalDatabaseUrl();
const label = process.argv[1] || "backfill";
const target = describeUrl(process.env.DATABASE_URL || "");
if (!process.env.DATABASE_URL || !target || target.kind === "invalid") {
  console.error(`${label}: DATABASE_URL is missing. Set the local Postgres URL in .env.local.`);
  process.exit(1);
}
printTarget(label, target);
if (target.kind === "local") {
  // Local Postgres is the only default target for these one-off backfills.
} else if (process.env.CONFIRM_REMOTE_DB === target.host) {
  process.env.ALLOW_REMOTE_DATABASE = "1";
  console.warn(
    `WARNING: this backfill will modify ${target.kind} host=${target.host} db=${target.database}.`,
  );
} else {
  console.error(
    `REFUSED: ${label} would modify ${target.kind} host=${target.host} db=${target.database}.`,
  );
  console.error("Schema changes go through npm run db:migrate:neon, not this script.");
  console.error(
    `To run this data backfill on purpose: CONFIRM_REMOTE_DB='${target.host}'`,
  );
  process.exit(1);
}
