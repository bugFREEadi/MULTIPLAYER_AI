# Database migrations

Two databases stay separate:

| | Local | Production |
| --- | --- | --- |
| Database | Postgres on `localhost:5432`, database `multiplayer_ai` | Neon |
| Where the URL lives | `DATABASE_URL` in `.env.local` (and the same value in `.env` if that file exists) | Vercel environment variable `DATABASE_URL` |
| How schema changes get there | `npm run db:migrate` | `npm run db:migrate:neon` |

`.env` and `.env.local` are gitignored. The Neon connection string is not in the repo. `npm run build` does not migrate.

## Day to day

1. Change `src/db/schema.ts`.
2. Generate a SQL file: `npm run db:generate`.
3. Apply it locally and try the feature: `npm run db:migrate`.
4. When that migration should exist on Neon, copy the production `DATABASE_URL` from Vercel into the shell for one command:

```bash
NEON_DATABASE_URL='postgresql://…' npm run db:migrate:neon
```

5. Before relying on the new feature in production, check that Neon has caught up:

```bash
NEON_DATABASE_URL='postgresql://…' npm run db:status:neon
```

`db:status` prints each file in `drizzle/` as `applied` or `PENDING`. Exit code `0` means that database matches the files. Exit code `1` means it is behind, or a stored hash no longer matches the SQL file.

Local check, any time:

```bash
npm run db:status
```

## What each command is allowed to touch

| Command | Local Postgres | Neon |
| --- | --- | --- |
| `npm run db:generate` | Writes a file only. No database. | Same. |
| `npm run db:migrate` | Yes. Refuses any non-localhost URL. | No. |
| `npm run db:migrate:neon` | No. `NEON_DATABASE_URL` must be a `neon.tech` host. | Yes. Pending SQL only. |
| `npm run db:status` | Read-only. | No. |
| `npm run db:status:neon` | No. | Read-only. |
| `npm run db:studio` | Yes. | No. |
| `npm run db:studio:neon` | No. | Opens Studio. Studio can edit and delete rows. |
| `npm run db:push` | Local only, and it can drop columns. It does not write a migration file. | No command. A direct `drizzle-kit push` against a remote URL is refused. |

`db:migrate` and `db:migrate:neon` run Drizzle's migrator. That applies SQL files whose journal timestamp is newer than the last row in `drizzle.__drizzle_migrations`. It does not wipe tables.

Check Neon with `db:status:neon` before `db:migrate:neon`. If a file is `PENDING` but those columns already exist, do not migrate.

`0018_session_general_access.sql` does not rewrite `general_access` when any session is already something other than `private`. `0012_onboarding_columns.sql` only fills users whose `onboarding_completed_at` is still null. `0017_users_last_seen_at.sql` only moves `last_seen_at` forward. Other files are schema changes (create, add column, add constraint) and do not rewrite session visibility.

## Safeguards

- Local migrate, status, studio, and push read `DATABASE_URL` from `.env.local`. If `.env` names a different host or database, they stop.
- `npm run dev` refuses to boot when `DATABASE_URL` is not localhost. Production (`NODE_ENV=production`, including Vercel) is the runtime that may use Neon.
- Scripts under `scripts/` that connect to the database import `guard-local-db.mjs` and exit unless the URL is localhost. They print `local host=… db=…` before doing anything.
- `scripts/migrate-control-v2.ts` and `scripts/migrate-workspaces-v1.ts` are one-off data backfills from earlier milestones. They are not how schema ships. They refuse a remote URL unless you also set `CONFIRM_REMOTE_DB` to the exact host they print.
- There is no seed or reset script in `package.json`.

Leave `DRIZZLE_ALLOW_REMOTE` and `ALLOW_REMOTE_DATABASE` unset in env files. The Neon npm scripts set the Drizzle flag themselves for that one process.
