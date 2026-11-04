# Slack-parity progress

This file is the resume point for the Slack-inspired feature work. A new
session should be able to continue from this file alone. Update it after
every commit: item, status, commit hash, spec name, notes.

## Where we are

- Branch: `feature/power-user-phase-a` (tracks `origin/feature/power-user-phase-a`).
- Current phase: **Phase 0 complete, awaiting go for Phase 1.**
- Last commit on the branch: `d3eb37f`.
- Backup push done on 2026-11-04: `586d02b..d3eb37f`.

## Hard rules (summary; the full prompt is authoritative)

1. `session_events` is append-only. No UPDATE/DELETE. No message edit or
   delete. View-state features write their own tables. Only new event
   types allowed: `pin_added`, `pin_removed`.
2. Every read path goes through the shared access functions
   (`getSessionAccess` / `listAccessibleSessions` in
   `src/lib/sessions/session-access.ts`, surfaced through
   `listSessionsForActor` in `src/lib/sessions/sessions.ts`). A team admin
   without a seat (`access.source === "team_admin"`) never receives
   message content from a new surface. Opening the session page is the
   only logged view (`src/lib/sessions/admin-access-log.ts`).
3. All message text renders through `src/components/message-text.tsx`.
   No `dangerouslySetInnerHTML`, no `rehype-raw`, no HTML from the DB.
4. Anything that needs a real model is MOCK-VERIFIED ONLY. In mock mode
   (`MOCK_AI_RESPONSES` is anything except `"false"`, see
   `isMockAiEnabled` in `src/lib/mock-ai.ts`) never show a fluent
   generated answer; show retrieval results with citations and label mock
   output "Demo response".
5. User-facing copy only (no step numbers, table names, dev shorthand).
   shadcn/ui, cream background, orange accent.
6. Local Postgres only until Phase 6. Never Neon except as Phase 6 says.
7. Migrations additive and idempotent only (`IF NOT EXISTS`, no data
   updates, no drops, no changes to existing columns).
8. Commit per item, never to `main`, never force-push, never commit `.env`
   or connection strings. Before each commit: `tsc --noEmit`, eslint on
   touched files, the new specs.
9. Out of scope: Workflow Builder, message edit/delete, huddles, clips,
   canvas, lists, schedule send, custom status/DND, polls, emoji
   workflows, custom emojis, giphy/shrug, huddle notes.

## How to run things

- Typecheck: `./node_modules/typescript/bin/tsc --noEmit`
- Lint: `npx eslint <files>` (config `eslint.config.mjs`)
- Dev server: exactly one `npm run dev` on `http://localhost:3000`. It
  refuses a non-localhost `DATABASE_URL` unless `ALLOW_REMOTE_DATABASE=1`
  (never set that).
- Playwright: `unset PLAYWRIGHT_BROWSERS_PATH && npx playwright test [files]`.
  `testDir ./e2e`, 1 worker, no webServer, `baseURL http://localhost:3000`.
  Every spec refuses a non-local `DATABASE_URL` and prints
  `local host=localhost:5432 db=multiplayer_ai`. Confirm the DB from that
  line; do not print `DATABASE_URL`.
- Clerk dev instance rate-limits user creation and sign-in. Specs create
  `+clerk_test@example.com` users and delete them in `afterAll`. Space
  Clerk-heavy runs ~90 s apart. Do not claim Too Many Requests without a
  captured error.
- Playwright hook timeout: put `testInfo.setTimeout(180000)` as the first
  line of `beforeAll`; `test.describe.configure({ timeout })` does not
  raise it.
- Migrations: `npm run db:migrate` (local). Journal `drizzle/meta/_journal.json`,
  files `drizzle/00NN_*.sql`. Latest applied: `0020_session_read_markers`.
  Next number: `0021`. Never rerun `0018` or earlier.
- Do not stage `test-results/`, `e2e/.auth/`, `.env*`.

## Key code map

| Concern | Where |
|---|---|
| Access rules | `src/lib/sessions/session-access.ts` (`getSessionAccess`, `listAccessibleSessions`, `canManageShare`) |
| Session list + unread counts | `src/lib/sessions/sessions.ts` (`listSessionsForActor`) |
| Event append (only sequencer) | `src/lib/sessions/events.ts` (`appendSessionEvent`) |
| Send rules / completed block | `src/lib/sessions/send-block.ts`, `src/lib/sessions/events.ts` |
| RBAC choke point | `src/lib/rbac.ts`, `src/lib/permissions.ts` |
| Admin view log | `src/lib/sessions/admin-access-log.ts`, table `admin_session_views` |
| Read markers | `src/lib/sessions/read-marker.ts`, table `session_read_markers` |
| Message search | `src/lib/sessions/event-search.ts`, `GET /api/sessions/search` |
| Drafts (browser) | `src/lib/composer-draft.ts`, key `mp-composer-draft:<app user id>:<session id>` |
| Palette | `src/components/command-palette.tsx`, recents key `mp-recent-items:<clerk id>` |
| Message rendering | `src/components/message-text.tsx` |
| Seat removal | `src/lib/sessions/session-seat.ts` (`dropSeat`), `src/lib/org/org-admin.ts` |
| Guests | `src/lib/guest-auth.ts`, `guest_invites`, `/guest/s/:id` |
| Branching | `src/lib/sessions/branching.ts`, `/api/sessions/:id/{branch,branches,merge}`, `/sessions/compare` |
| Handoff | `src/lib/sessions/handoff.ts`, `/api/sessions/:id/handoff`, Inngest cron |
| Memory | `src/lib/memory/memory.ts` (statuses `pending | curated | rejected`; scopes `company | team | project | personal`) |
| Tool Mesh | `src/lib/tool-mesh.ts` (`SUPPORTED_TOOLS = ["github"]`), `/api/org/tools/*`, `src/app/settings/tools` |
| Secrets envelope | `src/lib/crypto-secrets.ts` (`encryptJson` / `decryptJson`) |
| Inngest | `src/inngest/functions.ts` (handoffs, control expiry, budget, memory extraction, manager node) |
| Live stream | `src/lib/realtime.ts`, `GET /api/sessions/:id/live` (SSE) |
| Sidebar / nav | `src/components/app-shell.tsx` |

## Phase 0 audit (code, 2026-11-04)

Status words: BUILT / PARTIAL / NOT BUILT.

| # | Item | Code status | Evidence | Differs from starting status? |
|---|---|---|---|---|
| 11 | Cmd+K palette | BUILT | `command-palette.tsx`; sessions from `GET /api/sessions` (shared list); recents are hrefs only keyed `mp-recent-items:<clerk id>`; spec `e2e/command-palette.spec.ts` | No. Note for Phase 1: recents are not cleared on sign-out; keyed by Clerk id (drafts use the app uuid). |
| 12 | Search filters | BUILT | `event-search.ts`: `from:`, `in:`, `before:`, `after:`; ILIKE with `ESCAPE '!'` on `payload->>'content'` of `user_message`/`agent_message` only; limit 50; seat filter (`member`/`team` only); guests 403. Specs `event-search`, `search-seat` | No. Note for Phase 1: no query length cap, no pagination (limit 50 only). |
| 20 | Drafts | BUILT | `composer-draft.ts`: per app user + session, 20,000-char cap, cleared on `access_revoked` and before the three Clerk sign-outs; guests store nothing. Spec `composer-draft` | No. Judgment call for Phase 1: a completed session currently shows the draft in the disabled composer (accepted behaviour from A4). The new prompt says "never restored into a completed session". |
| 22 | Mark unread | BUILT | `read-marker.ts`, table `session_read_markers`, per-user, works for Observer/Auditor/completed, external collaborators; guests 403; marker deleted with the seat; `team_admin`/`team`/`guest` rows report 0. Multi-tab hold via `sessionStorage` `mp-unread-hold:<session id>`. Specs `session-unread`, `unread-filter`, `search-seat` | No. Note for Phase 1: multi-tab behaviour is in code, not documented in a user-facing place. |
| 25 | Formatting + markdown | BUILT | `composer-format.ts` shortcuts, `message-text.tsx` single renderer (allow-list, `urlTransform`, no raw HTML). Used by `session-view-client.tsx` and `compare-client.tsx`. Specs `composer-format`, `message-markdown` (script, img onerror, `javascript:`, `data:`) | No. |
| 9 | Guest access | BUILT | Expiry on open stream (`dad4784`), invite delete closes stream, leave/remove/revoke (`0517002`). Specs `guest-live-expiry`, `session-remove`, `live-stream` | No (starting status "COVERED"). |
| 10 | Branching + compare | BUILT | `branching.ts`, `/api/sessions/:id/branch`, `/branches`, `/merge`, `/sessions/compare` | No ("COVERED"). Phase 1 re-verifies. |
| 2 | Handoff briefs + Ask | PARTIAL | Handoff: `handoff.ts`, on-demand route + 3-hourly Inngest cron, mock prefix `[MOCK HANDOFF BRIEF]`. Ask: no `/ask` page, no retrieval endpoint, no palette entry. | No. |
| 16 | Connectors | PARTIAL | GitHub only: `SUPPORTED_TOOLS = ["github"]`, OAuth connect/callback, encrypted envelope, permission model allowed/restricted/requires_checkpoint with per-agent overrides, disconnect. No Linear, Slack, or Notion. | No. |
| 19 | Activity / inbox | PARTIAL (unread filter only) | Sessions list has an Unread filter chip and per-row badge. There is no inbox page, no sidebar counts, no aggregate of pending checkpoints, suggestions, task nodes, access requests, or mentions. Per-session `GET /api/sessions/:id/pending-decisions` exists. | No. Answer to the question: Unread filter only. |
| 24 | User groups | NOT BUILT | No table, route, or UI. | No. |
| 15 | Keyword notifications | NOT BUILT | "keyword" in code refers to checkpoint policy keywords only. | No. |
| 30 | Sidebar sections | NOT BUILT | — | No. |
| 5 | Save for later | NOT BUILT | — | No. |
| 18 | Reminders | NOT BUILT | — | No. |
| 13 | Slash commands | NOT BUILT | Composer has markdown shortcuts only. | No. |
| 23 | Pins | NOT BUILT | — | No. |
| 32 | FAQ from memory | NOT BUILT | Memory facts exist with `curated` status and scope visibility (`retrieveMemoryForSession`), used for agent context only. | No. |
| 28 | Standup bot | NOT BUILT | Delegation (`/api/sessions/:id/delegate`, `manager-agent.ts`) and Inngest exist; no schedule, no standup session. | No. |

No differences from the starting status. Phase 1 notes above are the
items to check or decide.

## Phase 1 (final check of BUILT items)

Not started. Results table goes here (item, result, fixes, commit).

## Phase 2 (schema, single approval gate)

Not started. Migrations `0021+` go here with the approval date.

## Phase 3 (finish PARTIAL items)

| Item | Status | Commit | Spec | Notes |
|---|---|---|---|---|
| #19 Activity inbox | NOT STARTED | | | |
| #2 Ask | NOT STARTED | | | |
| #16 Connectors (Linear, Slack, Notion) | NOT STARTED | | | |

## Phase 4 (deferred items)

| Item | Status | Commit | Spec | Notes |
|---|---|---|---|---|
| #24 User groups | NOT STARTED | | | |
| #15 Keyword notifications | NOT STARTED | | | |
| #30 Sidebar sections | NOT STARTED | | | |
| #5 + #18 Save / remind | NOT STARTED | | | |
| #13 Slash commands | NOT STARTED | | | |
| #23 Pins | NOT STARTED | | | |
| #32 FAQ from memory | NOT STARTED | | | |
| #28 Standup bot | NOT STARTED | | | |

## Phase 5 (pre-merge verification)

Not started.

## Phase 6 (git and Neon)

Not started. Neon commands only with explicit confirmation in chat.

## Commits on this branch (newest first, beyond origin/main)

| Hash | What |
|---|---|
| `d3eb37f` | Seatless admins cannot search private message text; drafts dropped on seat loss and sign-out |
| `089bcf4` | Message search on the sessions list (B4) |
| `be58f13` | Browser composer drafts (A4) |
| `8780d30` | Unread filter (B1) |
| `3f0edc9` | Per-user read cursor / mark unread (A3) |
| `0517002` | Leave, remove seat, revoke invite; closes open stream |
| `8a14fb7` | Seatless team-admin view/export log (Option A) |
| `dad4784` | Guest stream closes on invite expiry or deletion |
| `8884ad5` | Stop live delivery after an access change |
| `586d02b` | Close revoked live streams without waiting on the heartbeat |
| `e07c534` | Fewer Clerk sign-ins in e2e |

## Known test-suite flakes (do not "fix" without a proven product bug)

- `session-access` "share, join, request…": join banner still present 5 s
  after Join session, and a share-dialog race when Share is clicked
  before the personal session heading is visible. The prompt for Phase 5
  treats join-banner and share-dialog failures as product bugs until
  evidence says otherwise.
- `admin-access-log` and `live-stream` `beforeAll` sometimes exceed 30 s
  during Clerk sign-in (no `testInfo.setTimeout` in those hooks).
- Clerk `Too Many Requests` under a full suite; cite the captured error.
