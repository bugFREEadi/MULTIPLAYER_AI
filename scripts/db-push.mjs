import { spawnSync } from "node:child_process";
import { requireLocal } from "./db-target.mjs";

const target = requireLocal("db:push");
console.log(
  "WARNING: db:push changes the live schema to match src/db/schema.ts and can drop columns.",
);
console.log("It does not write a file in drizzle/. There is no Neon push command.");

const env = { ...process.env, DATABASE_URL: target.url };
delete env.DRIZZLE_ALLOW_REMOTE;
const result = spawnSync("node_modules/.bin/drizzle-kit", ["push"], {
  stdio: "inherit",
  env,
});
process.exit(result.status === null ? 1 : result.status);
