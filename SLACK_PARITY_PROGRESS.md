# Slack-parity progress

This file is the resume point for the Slack-inspired feature work. A new
session should be able to continue from this file alone. Update it after
every commit: item, status, commit hash, spec name, notes.

## Where we are

- Branch: `feature/power-user-phase-a` (tracks `origin/feature/power-user-phase-a`).
- Current phase: **Phase 2 approved and applied locally (2026-11-04).
  Phase 3 built (#19, #2, #16) and reported; waiting on review.**
- Last commit on the branch: see the commit table below.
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

Locked decisions came from the user on 2026-11-04; they are recorded in the
notes column so they are not re-asked.

| # | Item | Result | Fixes | Commit | Spec |
|---|---|---|---|---|---|
| 1 | #20 Completed drafts | DONE | Draft text stays in `localStorage` but is not placed in the composer while the session is `completed`; writes are held too, so the stored text survives. Reopen restores it. Guests still store nothing. | `1bd1044` | `composer-draft` (5/5) |
| 2 | #11 Palette recents | DONE | `mp-recent-items:<Clerk id>` is removed on the three sign-out paths (account menu, settings, org-invite), next to the draft clear. Key stays on the Clerk id; recents stay hrefs only. New `src/lib/palette-recents.ts`. | `ad4303d` | `command-palette` (new last test) |
| 3 | #12 Search caps | DONE | Query over 200 characters → 400 (`SEARCH_QUERY_LIMIT`); input `maxLength=200`. Limit 50 kept, fetch 51 → `hasMore`; UI note "Showing the first 50 matches…". ILIKE escape now covers `!`, `%`, `_`, `\`. Content only; seat filter unchanged (`member`/`team`). | `be2937a` | `event-search` (8/8), `search-seat` |
| 4 | Search performance | DONE, INDEX APPLIED LOCALLY | ~500k synthetic events seeded in a rolled-back transaction on local Postgres (nothing kept). **Before:** p95 284 ms and 419 ms over two runs (max 761 ms), parallel seq scan. **After** (`pg_trgm` GIN partial index): p95 88 ms (rare word 7, medium 40, common 104, no-match 0.5), bitmap index scan, build ~15 s on 500k rows. Migration `drizzle/0021_message_search_trgm.sql` approved and applied with `npm run db:migrate` on `localhost:5432/multiplayer_ai` on 2026-11-04; Neon untouched. `event-search` 8/8 and `search-seat` 4/4 after applying. | `8a70579` | `event-search`, `search-seat`; bench in `/tmp` (not in repo) |
| 5 | #22 Unread multi-tab | DOCUMENTED | See "Unread hold across tabs" below. No code or copy change. | this file | `session-unread`, `unread-filter` |
| 6 | #25 XSS | VERIFIED, NO FIX NEEDED | `react-markdown` is imported only in `src/components/message-text.tsx`; no `innerHTML`, `srcDoc`, `rehype-raw`, or sanitizer anywhere in `src`. Message bodies on the session page (6 places) and compare page go through `MessageText`. Search snippets, memory facts, and the timeline label are React text nodes (inert). | — | `message-markdown` (5/5), `composer-format` (3/3) |
| 7 | #9 Live revocation | VERIFIED | `guest-live-expiry` 5/5, `session-remove` 7/7, `live-stream` 7/7, `admin-access-log` 7/7, `join-banner` 2/2. Product fix found on the way: the session detail fetch returned 401 ("Clerk session missing") on the first request after a hard navigation and the page stayed on Unauthorized; one 800 ms retry fixes it. | `d8b215a` | as listed |
| 7 | #10 Branching + compare | VERIFIED, SPEC ADDED | There was no e2e spec. New `e2e/branching.spec.ts`: fork at an event (branch starts with 0 events, parent count unchanged), branch-only message never reaches the parent, Observer and outsider refused (403), parent seat does not carry over, compare page renders both sides through `MessageText`, merge recorded in `branch_merges` with no `session_events` row, Observer cannot merge. | `c6cfff6` | `branching` (4/4) |
| 7 | `session-access` share-dialog failure | EXPLAINED, SPEC FIXED | Evidence: the "Personal share" session landed in the team org (`orgs.kind = team`, `general_access = team`), so the dialog correctly showed team controls. Cause: the owner tab was still on a team session, and `requireSessionAccess` auto-switches `users.active_org_id` back to that org on every poll (`maybeAutoSwitchWorkspaceForSession`); the API workspace switch in the spec was undone within 2 s. Timing in the spec, not a product bug; the spec now leaves the session page first. Access rules untouched. | `c6cfff6` | `session-access` (1/1) |
| 7 | `session-access` join-banner failure | NOT REPRODUCED | Passed on both runs this phase. Earlier failures ("Unauthorized" page under the banner) match the first-request 401 fixed in `d8b215a`. | `d8b215a` | `session-access` |

### Unread hold across tabs (item 5, documentation only)

- When a user marks a session unread, the session page in that tab sets
  `sessionStorage["mp-unread-hold:<session id>"] = "1"`.
- While that key is set, that tab does not write a read marker for the
  session, so the unread state survives the tab staying open on the session.
- `sessionStorage` is per tab. A second tab on the same session has no hold
  and marks the session read on its next focus or load; the first tab's
  hold is then stale until it is cleared (navigating away or reopening the
  session from the list).
- Nothing is sent to the server for the hold. The read marker itself lives
  in `session_read_markers` (per user, per session).
- Decision: keep as is. No user-facing help copy for this.

### Item 4: migration `0021` (applied locally, commit `8a70579`)

`drizzle/0021_message_search_trgm.sql`, journal entry `idx 21`. Contents:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "session_events_message_content_trgm_idx"
  ON "session_events"
  USING gin ((payload->>'content') gin_trgm_ops)
  WHERE event_type IN ('user_message', 'agent_message');
```

Additive and idempotent. No table, column, or data changes. Approved and
applied locally on 2026-11-04 (`npm run db:migrate`); `pg_trgm 1.6` and the
index confirmed in `pg_extension` / `pg_indexes`. Still to run on Neon in
Phase 6 only, with the same file.

## Phase 2 (schema, single approval gate)

**Approved 2026-11-04 as written** (including `user_notification_mutes`,
`org_standup_runs`, the `kind` CHECK, no excerpt column, `schema.ts` to be
added with the first code that reads each table). Applied locally with
`npm run db:migrate` the same day; a second run was a no-op (29 journal rows
before and after). Commit `2835279`. Neon untouched until Phase 6.

| File | Adds | Caps |
|---|---|---|
| `0022_user_notifications.sql` | `user_notifications` (mention / keyword / connector; no message text; `dedupe_key` unique) | 100 unread per user: app, oldest marked read; 10-minute keyword dedupe: DB |
| `0023_user_notification_keywords.sql` | `user_notification_keywords` (slot 1..20), `user_notification_mutes` | 20 per user: DB |
| `0024_org_user_groups.sql` | `org_user_groups`, `org_user_group_members` (composite FKs to group+org and to `org_memberships`) | 50 per org, 200 per group: app |
| `0025_user_saved_items.sql` | `user_saved_items` (`remind_at` UTC, `reminder_dismissed_at`; one per user+event) | 500 per user: app |
| `0026_session_pins.sql` | `session_pins` (slot 1..5; one per event) | 5 per session: DB |
| `0027_org_standup_schedules.sql` | `org_standup_schedules` (default off, `run_time`, `timezone`, `killed_at`), `org_standup_runs` (`UNIQUE (org_id, run_on)`, org FK RESTRICT) | one run per org per day: DB |
| `0028_connected_tools_connector_state.sql` | six columns on `connected_tools`: `settings` jsonb, `granted_scopes`, `last_error`, `last_error_at`, `rate_limited_until`, `revoked_at` | `last_error` ≤ 1000: DB |

FK rule used: view-state and user-preference rows CASCADE with their parent;
`org_standup_runs` (audit-like) RESTRICT on the org. No SQL copy of the
session access rule anywhere; seat filtering happens in the app through
`getSessionAccess` / `listAccessibleSessions`.

## Phase 3 (finish PARTIAL items)

| Item | Status | Commit | Spec | Notes |
|---|---|---|---|---|
| #19 Activity inbox | BUILT | `4b12440` | `activity-inbox` (6/6) | `/activity` page + sidebar item with count. One function `getActivityInbox` (`src/lib/activity/inbox.ts`): session ids from `listSessionsForActor` filtered to `member`/`team`, then four fixed queries (unresolved checkpoints, open suggestions, pending access requests, open task nodes assigned to me) and unread from the same list. Rows: checkpoint (exact `required_role` match, never Observer/Auditor), suggestion (`suggestion.resolve` roles), access request (seat with `members.invite`), task; completed sessions keep unread, lose actions. No message text in any row; excerpts are not stored or returned. Deep link `/sessions/:id#event-<id>` (new `id` on timeline items; bottom-follow pauses once for the anchor). Seatless admin and team member without view get nothing from a private session; guest 403. `GET /api/activity` and `?summary=1`. |
| #2 Ask | BUILT (MOCK-VERIFIED ONLY for the answer path) | `defe69d` | `ask` (6/6) | `/ask` page + sidebar/palette entry, `POST /api/ask`. One function `askAcrossSessions` (`src/lib/ask/ask.ts`): sessions from `listSessionsForActor` filtered to `member`/`team` (the shared rule; an unseated org admin is `team_admin` on every session, so, as with search, they get no message content); events `user_message`/`agent_message`/`handoff_brief` matched by word, plus `memory_facts` with `status = 'curated'` only (company/team scope of the active workspace, project scope only for readable sessions, personal only for the caller). Sources numbered `[1..n]`, each with session, date, excerpt (via `MessageText`), link to `/sessions/:id#event-<id>` (facts link to the session only). Mock mode: `mode: "demo"`, `answer: null`, note "Answer summaries need a live model.", card headed "Demo response". Live path (`MOCK_AI_RESPONSES=false`, LIVE-UNVERIFIED): soft-lock check via `assertOrgBudgetAllowsNewWork`, one `generateText` call, every sentence must end with `[n]`, otherwise answer dropped to results-only. Per-user limit 20/min (Redis, in-memory fallback) → 429. Questions 3–300 chars → else 400. Guest 403. No `session_events` rows written (spec asserts the count). **Open question**: live cost is returned in the response but has nowhere to persist (budget sums `session_events.cost_usd`, which Ask must not write) — needs a decision, see Phase 3 report. |
| #16 Connectors (Linear, Slack, Notion) | BUILT, **LIVE-UNVERIFIED** (stubbed HTTP + recorded fixtures) | `5d7d6c0` | `connectors` (8/8) | Common interface in `src/lib/connectors/` (`types.ts` registry with scopes/reads/writes, `core.ts` connection lookup + the one HTTP path that records 429 → `rate_limited_until`, 401/403 → `revoked_at`, other failures → `last_error`; `oauth.ts` Linear/Notion sign-in; `linear.ts`, `slack.ts`, `notion.ts`; `actions.ts` checkpointed writes). All three go through `connected_tools` (encrypted `auth_config`, the 0028 columns now mirrored in `schema.ts`) and `agent_tool_permissions`: Restricted turns a tool off everywhere, reads at session creation run only when Allowed, and **writes always raise a checkpoint** (`authorizeToolInvocation({ write: true })`), executed from `resolveCheckpoint` on approve only. **Linear**: issues for related context in the two templates (`incident_response`, `architecture_decision`), create issue from the session panel behind a checkpoint; team key setting. **Slack**: incoming webhook (scope `incoming-webhook`), outbound only, fires on `checkpoint_raised` and `handoff_brief`; default text has no title (toggle off by default) and always a link; per-event toggles; test message. **Notion**: read-only `/v1/search` of pages shared with the integration, for related context. Connect/settings/disconnect/revoke are Owner/Admin only (new routes); revoke calls Linear's revoke endpoint when live. Demo connections (mock mode only) replay fixtures in `src/lib/connectors/fixtures/`; the spec's Slack target is a local webhook receiver. Marketing copy untouched. |

### Connectors: going live (LIVE-UNVERIFIED until these exist)

| Connector | Env vars | Redirect URL to register | Notes |
| --- | --- | --- | --- |
| Linear | `LINEAR_CLIENT_ID`, `LINEAR_CLIENT_SECRET` | `{APP_URL}/api/org/tools/linear/callback` | Scopes requested: `read`, `issues:create`. Revoke uses `POST https://api.linear.app/oauth/revoke`. |
| Notion | `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` | `{APP_URL}/api/org/tools/notion/callback` | Public integration, `owner=user`. Notion has no revoke endpoint; the user removes the integration in Notion. |
| Slack | none (per-workspace incoming webhook URL, pasted in Settings → Tools) | — | Create a Slack app with the `incoming-webhook` scope, add it to the target channel, paste the `https://hooks.slack.com/…` URL. Outside production, `localhost` / `127.0.0.1` webhook targets are also accepted so the spec can host a receiver. |

`APP_URL` (or `NEXT_PUBLIC_APP_URL`) decides the redirect host and the link in Slack messages; default `http://localhost:3000`.

### Phase 3 open questions (stop conditions raised, not resolved)

1. **Ask live-model cost has nowhere to persist.** `getOrgMonthlySpend` sums `session_events.cost_usd`; Ask must not write `session_events`. The live path checks the soft-lock and returns the cost in the response, but it does not count toward the budget. Options: a small `org_usage_events` table (new table → needs your approval), or accept "soft-lock checked, cost not counted" for Ask.
2. **Pre-existing gap, unchanged:** `GET/POST /api/org/tools` and `PATCH /api/org/tools/:id` (permission) have no Owner/Admin check; any member can toggle permissions. The new connection/settings/revoke/test routes require Owner/Admin. Tightening the old routes is a behaviour change I left alone.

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

- `5d7d6c0` Add Linear, Slack, and Notion connectors behind the Tool Mesh with stubbed HTTP and checkpointed writes
- `e80710f` docs: record Ask (#2) status, spec, and the cost-persistence question

- `defe69d` Add Ask: cited retrieval across seated sessions and curated memory, results-only in demo mode

| Hash | What |
|---|---|
| `2835279` | Phase 2 schema `0022`–`0028` (applied locally) |
| `6547434` | Docs: applied search index and p95 |
| `8a70579` | Trigram index for message search (`0021`, applied locally) |
| `2ba28a9` | Phase 1 results in this file and `VERIFICATION_STATUS.md` |
| `c6cfff6` | Branching spec; session-access leaves the session page before the personal-workspace step |
| `d8b215a` | Retry the session detail fetch once on a first-request 401 |
| `be2937a` | Search: 200-character cap, backslash escape, "more than 50" signal |
| `ad4303d` | Clear palette recents for the signing-out account on every sign-out path |
| `1bd1044` | Completed session keeps its draft out of the composer until reopened |
| `7161d62` | `SLACK_PARITY_PROGRESS.md` (Phase 0) |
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

- `session-access` "share, join, request…": both earlier failure modes are
  explained in the Phase 1 table (first-request 401 → `d8b215a`; workspace
  auto-switch undoing the API switch → spec fixed in `c6cfff6`). If the
  join banner stays after Join again, check the dev log for a 401 on
  `GET /api/sessions/:id` first.
- Clerk first-request 401 ("[auth] ensureAppUserRow: no identity") still
  shows up on list/org polls right after a hard navigation; those callers
  recover on their next poll. Only the session detail fetch has a retry.
- `admin-access-log` and `live-stream` `beforeAll` sometimes exceed 30 s
  during Clerk sign-in (no `testInfo.setTimeout` in those hooks).
- Clerk `Too Many Requests` under a full suite; cite the captured error.
