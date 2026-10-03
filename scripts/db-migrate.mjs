import { spawnSync } from "node:child_process";
import { requireLocal, requireNeon } from "./db-target.mjs";

const mode = process.argv[2];
const env = { ...process.env };
let target;

if (mode === "local") {
  target = requireLocal("db:migrate");
  delete env.DRIZZLE_ALLOW_REMOTE;
  env.DATABASE_URL = target.url;
} else if (mode === "neon") {
  target = requireNeon("db:migrate:neon");
  env.DATABASE_URL = target.url;
  env.DRIZZLE_ALLOW_REMOTE = "1";
  console.log(
    "Applying pending SQL migrations only. This does not reset, seed, or drop existing rows.",
  );
} else {
  console.error("Usage: node scripts/db-migrate.mjs local|neon");
  process.exit(1);
}

const result = spawnSync("node_modules/.bin/drizzle-kit", ["migrate"], {
  stdio: "inherit",
  env,
});
process.exit(result.status === null ? 1 : result.status);
