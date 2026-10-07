import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { requireLocal, requireNeon } from "./db-target.mjs";

function journalEntries() {
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
  return journal.entries.map((entry) => {
    const sqlText = readFileSync(`drizzle/${entry.tag}.sql`);
    return {
      tag: entry.tag,
      when: Number(entry.when),
      hash: createHash("sha256").update(sqlText).digest("hex"),
    };
  });
}

const mode = process.argv[2];
const target =
  mode === "neon"
    ? requireNeon("db:status:neon")
    : mode === "local"
      ? requireLocal("db:status")
      : null;

if (!target) {
  console.error("Usage: node scripts/db-status.mjs local|neon");
  process.exit(1);
}

const sql = postgres(target.url, {
  prepare: false,
  max: 1,
  connect_timeout: 15,
});

try {
  let rows = [];
  try {
    rows = await sql`
      select id, hash, created_at
      from drizzle.__drizzle_migrations
      order by created_at desc
    `;
  } catch (error) {
    const code = error && typeof error === "object" ? error.code : undefined;
    if (code === "42P01" || code === "3F000") {
      rows = [];
    } else {
      throw error;
    }
  }

  const latest = rows[0] ? Number(rows[0].created_at) : null;
  const hashByWhen = new Map(rows.map((row) => [Number(row.created_at), row.hash]));
  let pending = 0;
  let mismatches = 0;

  for (const entry of journalEntries()) {
    const applied = latest !== null && latest >= entry.when;
    const stored = hashByWhen.get(entry.when);
    let note = applied ? "applied" : "PENDING";
    if (applied && stored && stored !== entry.hash) {
      note = "HASH MISMATCH";
      mismatches += 1;
    }
    if (!applied) pending += 1;
    console.log(`  ${note.padEnd(14)} ${entry.tag}`);
  }

  console.log(`tracked in database: ${rows.length}`);
  if (pending === 0 && mismatches === 0) {
    console.log("status: in sync");
  } else {
    if (pending > 0) console.log(`status: behind (${pending} pending)`);
    if (mismatches > 0) console.log(`status: hash mismatch (${mismatches})`);
    process.exitCode = 1;
  }
} finally {
  await sql.end({ timeout: 5 });
}
