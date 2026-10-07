import { config } from "dotenv";
import { existsSync, readFileSync } from "node:fs";

export function describeUrl(raw) {
  if (!raw || !String(raw).trim()) return null;
  const url = String(raw).trim().replace(/^["']|["']$/g, "");
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "invalid", host: "unparsed", hostname: "", database: "", url };
  }
  const hostname = parsed.hostname;
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, "").split("/")[0] || "");
  let kind = "remote";
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
    kind = "local";
  } else if (hostname === "neon.tech" || hostname.endsWith(".neon.tech")) {
    kind = "neon";
  }
  return { kind, host: parsed.host, hostname, database, url };
}

export function readEnvFileKey(file, key) {
  if (!existsSync(file)) return null;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    if (trimmed.slice(0, eq).trim() !== key) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return null;
}

/** Local commands use .env.local. A second URL in .env must name the same database. */
export function prepareLocalDatabaseUrl() {
  const fromLocal = readEnvFileKey(".env.local", "DATABASE_URL");
  const fromEnv = readEnvFileKey(".env", "DATABASE_URL");
  if (fromLocal && fromEnv) {
    const localTarget = describeUrl(fromLocal);
    const envTarget = describeUrl(fromEnv);
    if (
      localTarget.host !== envTarget.host ||
      localTarget.database !== envTarget.database
    ) {
      console.error("DATABASE_URL in .env.local and .env point at different databases.");
      console.error(
        `  .env.local: ${localTarget.kind} host=${localTarget.host} db=${localTarget.database}`,
      );
      console.error(
        `  .env:       ${envTarget.kind} host=${envTarget.host} db=${envTarget.database}`,
      );
      console.error(
        "Local commands use .env.local. Make the two files match, or remove DATABASE_URL from .env.",
      );
      process.exit(1);
    }
  }
  const chosen = fromLocal || fromEnv;
  if (chosen) process.env.DATABASE_URL = chosen;
  config({ path: ".env.local", quiet: true });
  config({ quiet: true });
  if (chosen) process.env.DATABASE_URL = chosen;
}

export function printTarget(label, target) {
  console.log(`${label}: ${target.kind} host=${target.host} db=${target.database}`);
}

export function requireLocal(label) {
  prepareLocalDatabaseUrl();
  const target = describeUrl(process.env.DATABASE_URL || "");
  if (!process.env.DATABASE_URL || !target || target.kind === "invalid") {
    console.error(
      `${label}: DATABASE_URL is missing. Set the local Postgres URL in .env.local.`,
    );
    process.exit(1);
  }
  printTarget(label, target);
  if (target.kind !== "local") {
    console.error("");
    console.error(
      `REFUSED: ${label} will not run against ${target.kind} (${target.host}).`,
    );
    console.error("Keep the local Postgres URL in .env.local.");
    console.error(
      "Apply schema to Neon with: NEON_DATABASE_URL='<Vercel DATABASE_URL>' npm run db:migrate:neon",
    );
    process.exit(1);
  }
  return target;
}

export function requireNeon(label) {
  const raw = process.env.NEON_DATABASE_URL;
  if (!raw) {
    console.error(`${label}: NEON_DATABASE_URL is not set in this shell.`);
    console.error(
      "Copy the production DATABASE_URL from Vercel, then run the command in MIGRATIONS.md.",
    );
    console.error("Leave that value out of .env and .env.local.");
    process.exit(1);
  }
  const target = describeUrl(raw);
  printTarget(label, target);
  if (!target || target.kind !== "neon") {
    console.error(
      `REFUSED: NEON_DATABASE_URL host is ${target?.host ?? "unparsed"} (${target?.kind ?? "invalid"}). Expected a neon.tech host.`,
    );
    process.exit(1);
  }
  return target;
}
