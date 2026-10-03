import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

let databaseHostname = "";
try {
  databaseHostname = new URL(connectionString).hostname;
} catch {
  throw new Error("DATABASE_URL is not a valid URL");
}
const localDatabase =
  databaseHostname === "localhost" ||
  databaseHostname === "127.0.0.1" ||
  databaseHostname === "::1";
if (
  !localDatabase &&
  process.env.NODE_ENV !== "production" &&
  process.env.ALLOW_REMOTE_DATABASE !== "1"
) {
  throw new Error(
    `DATABASE_URL points at ${databaseHostname}. Local dev connects to localhost only. Production schema changes use npm run db:migrate:neon.`,
  );
}

const client = postgres(connectionString, { prepare: false });

export const db = drizzle(client, { schema });
