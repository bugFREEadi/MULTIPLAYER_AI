import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const databaseUrl = process.env.DATABASE_URL ?? "";
let hostname = "";
try {
  hostname = databaseUrl ? new URL(databaseUrl).hostname : "";
} catch {
  hostname = "";
}
const local =
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
const allowRemote = process.env.DRIZZLE_ALLOW_REMOTE === "1";
if (databaseUrl && !local && !allowRemote) {
  throw new Error(
    `Refusing Drizzle against ${hostname}. Use npm run db:migrate for local Postgres, or npm run db:migrate:neon for Neon.`,
  );
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
});
