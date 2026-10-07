import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

async function main() {
  const { db } = await import("../src/db");
  const { sql } = await import("drizzle-orm");

  const counts = await db.execute(sql`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS users,
      (SELECT COUNT(*)::int FROM orgs) AS orgs,
      (SELECT COUNT(*)::int FROM sessions) AS sessions,
      (SELECT COUNT(*)::int FROM users WHERE org_id IS NULL) AS users_no_org
  `);

  const orgSizes = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE c = 0)::int AS orgs_with_0_users,
      COUNT(*) FILTER (WHERE c = 1)::int AS orgs_with_1_user,
      COUNT(*) FILTER (WHERE c > 1)::int AS orgs_with_gt1_user,
      COALESCE(MAX(c),0)::int AS max_users_in_org
    FROM (
      SELECT o.id, COUNT(u.id)::int AS c
      FROM orgs o
      LEFT JOIN users u ON u.org_id = o.id
      GROUP BY o.id
    ) t
  `);

  const cols = await db.execute(sql`
    SELECT table_name, column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name IN ('orgs','users')
    ORDER BY table_name, ordinal_position
  `);

  const nameMismatch = await db.execute(sql`
    SELECT COUNT(*)::int AS users_org_name_mismatch
    FROM users u
    JOIN orgs o ON o.id = u.org_id
    WHERE u.name IS NOT NULL
      AND o.name IS NOT NULL
      AND position(split_part(u.name, ' ', 1) in o.name) = 0
  `);

  const emptyNamedOrgs = await db.execute(sql`
    SELECT COUNT(*)::int AS empty_personal_named_orgs
    FROM orgs o
    WHERE (o.name ILIKE '%''s Org' OR o.name ILIKE '%''s org')
      AND NOT EXISTS (SELECT 1 FROM users u WHERE u.org_id = o.id)
  `);

  const sampleMulti = await db.execute(sql`
    SELECT o.id, o.name, COUNT(u.id)::int AS n
    FROM orgs o
    JOIN users u ON u.org_id = o.id
    GROUP BY o.id, o.name
    HAVING COUNT(u.id) > 1
    ORDER BY n DESC
    LIMIT 10
  `);

  const row = (r: { rows?: unknown[] } | unknown[]) =>
    Array.isArray(r) ? r[0] : (r as { rows: unknown[] }).rows?.[0] ?? r;

  console.log(
    JSON.stringify(
      {
        counts: row(counts as never),
        orgSizes: row(orgSizes as never),
        cols: Array.isArray(cols) ? cols : (cols as { rows: unknown[] }).rows,
        nameMismatch: row(nameMismatch as never),
        emptyNamedOrgs: row(emptyNamedOrgs as never),
        sampleMulti: Array.isArray(sampleMulti)
          ? sampleMulti
          : (sampleMulti as { rows: unknown[] }).rows,
      },
      null,
      2
    )
  );
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
