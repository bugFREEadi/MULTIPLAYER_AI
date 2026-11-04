# Phase 1 verification status

Statuses:
- **FULLY VERIFIED** — correctness does not depend on real AI output quality
- **MOCK-VERIFIED ONLY — needs re-verification with real API key** — depends on real model behavior/output
- **NOT STARTED** — not built yet

`MOCK_AI_RESPONSES` defaults to on (`!== "false"`). Flip to `false` after adding a real `ANTHROPIC_API_KEY` to re-test AI-dependent steps.

| Step | Feature | Status |
|---|---|---|
| 4 | Single-agent AI loop | MOCK-VERIFIED ONLY — needs re-verification with real API key |
| 5 | Frontend: auth + session list | FULLY VERIFIED |
| 6 | Frontend: static session view | FULLY VERIFIED |
| 7 | Frontend: streaming responses | MOCK-VERIFIED ONLY — needs re-verification with real API key |
| 8 | Real-time fan-out | FULLY VERIFIED |
| 9 | Role enforcement | FULLY VERIFIED |
| 10 | Checkpoint system | FULLY VERIFIED |
| 11 | Branching | FULLY VERIFIED |
| 12 | Async handoff | MOCK-VERIFIED ONLY — needs re-verification with real API key |
| 13 | Cost meter | MOCK-VERIFIED ONLY — needs re-verification with real API key |
| 14 | Tool Mesh | FULLY VERIFIED |
| 15 | Session templates | FULLY VERIFIED |
| 16 | Timeline / replay | FULLY VERIFIED |

## Notes

### Step 4
Part A mock path verified (2026-09-06):
- Single-turn: `user_message` then `agent_message` with `[MOCK RESPONSE]` prefix, fake `token_usage` + `cost_usd`
- Mock tool shape: `[mock_tool:github]` → `agent_tool_call` with `tool_call_id` / `tool_name` / `arguments`
- Concurrency: 3 parallel turns → contiguous sequence numbers, no gaps/duplicates

Real Claude content, provider `token_usage`, and real `cost_usd` remain unverified until `MOCK_AI_RESPONSES=false` and a valid `ANTHROPIC_API_KEY` are set.

### Step 5
**FULLY VERIFIED** (2026-09-06) — browser walkthrough confirmed by user:
1. Sign in at `/sign-in`
2. Land on `/sessions`
3. Session list correct
4. New Session creates + navigates to `/sessions/[id]`
5. Back + refresh — session still listed

Also includes Clerk Core 3 migration (`Show`, `ClerkProvider` inside `<body>`, resource-level `auth.protect()` on `/sessions`). No AI-output dependency.

### Step 6
**FULLY VERIFIED** (2026-09-06) — browser confirmed: user + mock agent bubbles in order after send/refetch. Mock agent text is expected; no real-API re-verify needed for this UI step.

### Step 7
**MOCK-VERIFIED ONLY — needs re-verification with real API key** (2026-09-06).
- Browser confirmed: longer message, agent bubble grows piece-by-piece, no flash/blank on swap; `[mock-stream client raw]` logs show spaced timestamps
- `useCompletion` + `POST /api/sessions/:id/stream` text protocol; mock chunked delays (~35ms); one `agent_message` via `appendSessionEvent` after stream ends
- Real Anthropic token-level chunk timing/size still unchecked until `MOCK_AI_RESPONSES=false` + valid key

### Step 8
**FULLY VERIFIED** (2026-09-06) — Redis pub/sub + live channel + suggestions.
- Every `appendSessionEvent` publishes `{ session_id, event }` to Redis `session:{id}`
- Live gateway: **SSE** `GET /api/sessions/:id/live` (not WebSocket/Ably)
- Two-tab Playwright harness: send from tab A → `user_message` + `agent_message` appear live in tab B (no refresh)
- `suggestion` / accept (→ `user_message` + agent stream) / dismiss; `POST .../members` for reviewer invite
- Mock agent text in the live agent event is expected; fan-out itself is not AI-key-dependent

**Spec deviations / deferred from Feature 1.1 (do not drop silently):**
- **SSE instead of WebSocket gateway / Ably** — pragmatic for Next.js App Router unidirectional event fan-out. Revisit if a later phase needs bidirectional real-time (client→server over the same socket, richer presence sync, etc.).
- **Liveblocks presence/cursors (avatars / who's-viewing) — NOT BUILT — deferred from Step 8, presence/cursors still needed.** Not blocking downstream steps; must be scheduled explicitly, not forgotten.

### Step 9
**FULLY VERIFIED** (2026-09-06) — single RBAC choke-point + take-control.
- `requireSessionPermission` / `assertSessionPermission` in `src/lib/rbac.ts` — all mutating session routes pass through this (not scattered allow-lists)
- Actions: `user_message.write`, `suggestion.write`, `suggestion.resolve`, `members.manage`, `session.take_control`
- `POST /api/sessions/:id/take-control` → membership updates + `role_change` event via Step 8 fan-out
- UI: participant role badges, permission-gated input (observers view-only), Take control control
- Verified: reviewer/observer cannot `user_message`; reviewer can suggest; take-control broadcasts `role_change` live; new pilot can write

### Step 10
**FULLY VERIFIED** (2026-09-06) — checkpoint policies + pause/resume.
- Table `checkpoint_policies` (migration `0001`); triggers `keyword` | `manual` evaluated now; `tool_call` / `budget_threshold` reserved for Steps 14 / 13
- Single evaluator `evaluatePolicies` in `src/lib/checkpoints.ts` — extend trigger union later, do not replace
- Keyword match supports `trigger_config.keyword` (legacy string) **and** `trigger_config.keywords` (string[]); `/settings/policies` seeds a default eng/ops keyword set with chip add/remove UI (2026-09-09 UX)
- `checkpoint_raised` / `checkpoint_resolved` via `appendSessionEvent` → Redis/SSE fan-out; session `status=paused_checkpoint` blocks new turns
- `POST /api/sessions/:id/checkpoints/:eventId/resolve` — only `required_role` may approve/reject; approve resumes and runs the deferred agent turn
- UI: rose checkpoint card with Approve/Reject; pause banner; org policy CRUD at `/settings/policies`
- Verified: keyword `"deploy"` → raise + pause; reviewer 403 on resolve; owner approve → resume + agent; further messages unblocked; stream path also pauses with 409

### Step 11
**FULLY VERIFIED** (2026-09-06) — branching without event copy.
- Table `branch_merges` (migration `0002`)
- `POST /api/sessions/:id/branch` — sets `parent_session_id` + `forked_from_event_seq`; branch starts `active` (independent of parent pause)
- `listSessionEvents` walks parent ancestry for seq ≤ fork, then own events; branch seq continues after fork floor; live channel still `session:{branchId}` only
- `POST /api/sessions/:id/merge` — human `mergeSummary` + `rejectedBranches`; no content auto-merge
- UI: “Branch from here”, `/sessions/compare?left=&right=`, merge record form
- Verified: fork @2 inherits only seq≤2; branch-only messages stay off parent; parent post-fork / pause does not affect branch; merge stores summary + rejected id

### Step 12
**MOCK-VERIFIED ONLY — needs re-verification with real API key** (2026-09-06).
- `handoff_brief` via `generateHandoffBrief` → `appendSessionEvent` (Step 8 fan-out); mock path when `MOCK_AI_RESPONSES!=="false"` with `[MOCK HANDOFF BRIEF]` prefix
- On-demand `POST /api/sessions/:id/handoff` (RBAC `session.handoff`, allowed while paused); schedule wired via Inngest cron every 3h → `runScheduledHandoffs` (`/api/inngest`) — light wire only, not deeply tested against long sessions
- `GET /api/sessions/:id/pending-decisions` — unresolved own-session `checkpoint_raised` (no matching `checkpoint_resolved`)
- UI: sky handoff brief card, Generate handoff button, Pending decisions panel
- Verified (mock): messages → on-demand brief in timeline with mock summary; open checkpoint appears in pending panel; resolve clears it
- Real LLM brief quality/token usage unchecked until `MOCK_AI_RESPONSES=false` + valid `ANTHROPIC_API_KEY`

### Step 13
**MOCK-VERIFIED ONLY — needs re-verification with real API key** (2026-09-06; spend-check UX fix 2026-09-09).
- Table `budget_limits` (migration `0003`): `org_id` PK, `monthly_limit_usd`, `alert_threshold_pct` (default 80), plus job-maintained `soft_locked` / `alert_active`
- Shared Sonnet 5 pricing (`$2` / `$10` per MTok) in `src/lib/pricing.ts` — mock fake tokens and real usage both use the same cost formula; agent_message / agent_tool_call (and handoff) persist `token_usage` + `cost_usd`
- `GET /api/sessions/:id/cost` — `sum(cost_usd)`; UI cost meter sums event `costUsd` from history + Step 8 live fan-out
- Org dashboard `/settings/budget` + `GET|PUT|POST /api/org/budget`; Inngest hourly `scheduled-budget-checks`
- **Spend-check fix (2026-09-09):** dashboard alert/soft-lock badges read **persisted** `budget_limits` flags (updated by `evaluateOrgBudget` via Save / POST Run spend check / cron). Soft-lock **enforcement** still uses live monthly spend so writes do not wait on the job. Button no longer silently disabled when no limit; shows explicit check result notice.
- Soft-lock (402) blocks **new** sessions/messages/branches when monthly spend ≥ limit; existing session status unchanged (not killed)
- Verified (mock): meter matches event sum; alert at threshold; soft-lock blocks new session/message; existing session stays `active`; Run spend check persists flags and updates UI
- Real Anthropic `token_usage` numbers still need re-check against this aggregation once `MOCK_AI_RESPONSES=false` + valid key

### Step 14
**FULLY VERIFIED** (2026-09-06 / OAuth confirm 2026-09-07).
- Tables `connected_tools`, `agent_tool_permissions` (migration `0004`); `agent_id` nullable until Step 17; Phase 1 scopes by `org_id` + `tool_id`
- `auth_config` stored as AES-256-GCM envelope via `TOOL_AUTH_ENCRYPTION_KEY`
- GitHub OAuth: connect redirect + callback; Tool Mesh UI at `/settings/tools`
- Permission gate in mock tool path verified earlier (restricted / requires_checkpoint / allowed)
- **OAuth connect confirmed:** org tool `github` status `active`, encrypted envelope intact, account `@bugFREEadi` returned by `GET /api/org/tools`

### Step 15
**FULLY VERIFIED** (2026-09-07).
- Template registry in `src/lib/session-templates.ts` (config object): `incident_response`, `architecture_decision`
- `sessions.session_template` set on create; seeds `template_state` event; updates via `template_update` + `POST /api/sessions/:id/template-updates`
- Views: `IncidentSessionView` / `ArchitectureSessionView` / generic `SessionViewClient` via `SessionRouter` — shared timeline + structured panels
- New Session picker on `/sessions` (generic / incident / architecture)
- Verified: incident + architecture sessions get `template_state` and panels API; generic session has no template event and still runs agent turns

### Step 16
**FULLY VERIFIED** (2026-09-07).
- Frontend-only timeline scrubber + jump-to-moment replay (`TimelineScrubber`, `src/lib/timeline-replay.ts`)
- Reconstructs display for events with `sequence_number ≤ N` using the same visibility/rendering rules as live (messages, checkpoints, handoff briefs, template events)
- Branch sessions use existing Step 11 `listSessionEvents` ancestry — scrubber shows inherited parent history ≤ fork + branch own events
- Replay banner (“Viewing session as of event #N — Return to live”); live fan-out continues into full `events` while scrubbing; return-to-live shows current state
- Verified: mixed timeline scrub helpers (checkpoint visible before resolve, hidden after); branch fork @2 inherits only ≤2 then adds own events; parent unaffected

---

## Phase 1 complete

MVP covered: multiplayer roles, checkpoints, branching, handoff, cost meter, tool mesh (GitHub), session templates, timeline replay.

**Still deferred (not Phase 1 blockers, do not forget):**
- Liveblocks presence/cursors (deferred from Step 8)
- SSE vs WebSocket/Ably revisit if bidirectional real-time is needed later

---

# Phase 2 verification status

Statuses (same as Phase 1):
- **FULLY VERIFIED** — correctness does not depend on real AI output quality
- **MOCK-VERIFIED ONLY** — needs re-verification with real API key; note must say what mock cannot judge (quality/relevance/sensibility), not merely “needs a key”
- **NOT STARTED** — not built yet

| Step | Feature | Status |
|---|---|---|
| 17 | Agent Fleet Control Plane (2.4) | FULLY VERIFIED |
| 18 | Team AI Memory (2.1) | MOCK-VERIFIED ONLY |
| 19 | Delegation Chains / Manager Agent (2.3) | MOCK-VERIFIED ONLY |
| 20 | Cross-Org Collaboration + Guest Access (2.2) | FULLY VERIFIED |
| 21 | Context Spine (2.5) | FULLY VERIFIED |
| 22 | Pattern Library (2.6) | FULLY VERIFIED |
| 23 | Playbook extraction (2.8) | MOCK-VERIFIED ONLY |
| 24 | Session Intelligence & Analytics (2.7) | FULLY VERIFIED |

**Phase 2 complete** (2026-09-07). Do not start Phase 3 until explicit “go”.

## Notes

### Step 17
**FULLY VERIFIED** (2026-09-07) — registry / runs / metrics / per-agent tool scope are infrastructure, not AI-quality dependent.

Built:
- Tables `agents`, `agent_runs`; `sessions.agent_id`; partial uniques on `agent_tool_permissions` (org-default vs per-agent) — migration `0005`
- CRUD: `GET|POST /api/org/agents`, `GET|PATCH|DELETE /api/org/agents/:id`
- Metrics rollup: run count, fail-rate, avg duration, avg cost (from Step 13 `cost_usd` in run window), last-used
- `agent_runs` start/complete hooked into `runAgentTurn` + stream path; outcomes `success` | `failure` | `escalated` (checkpoint pause)
- Per-agent Tool Mesh: `authorizeToolInvocation` prefers agent override then org default; `PATCH /api/org/tools/:id` accepts `agent_id`
- Session bind: `agent_id` on create + `PUT /api/sessions/:id/agent`
- UI: `/settings/agents` Fleet dashboard; New Session agent picker

Verified (mock harness `scripts/verify-step17.ts`):
1. Created 3 agents with different model configs
2. Sessions bound to Alpha/Beta → `agent_runs` with `success` + completed timestamps/durations
3. Metrics rollup (runs, avg cost > 0, fail-rate) correct per agent
4. GitHub permission: Alpha `allowed` vs Beta `restricted` → allow vs block; Alpha `requires_checkpoint` → paused turn + `escalated` run

**Exceptions (not MOCK-VERIFIED — still infra gaps, not “mock can’t judge quality”):**
- Live calls for non-`anthropic` `model_provider` values are rejected until wired; mock mode does not need them
- Bound `system_prompt` / `model_id` are applied on the real Anthropic path but output quality is out of scope for this step

**Cleanup (2026-09-07):** Fleet Alpha/Beta/Gamma test agents deleted; org-default GitHub permission confirmed **`allowed`** (Step 14 `ensureOrgTool` seeds `restricted` on first stub, but the working Mesh state used for real gating demos is `allowed` — verify had briefly set `restricted`; restored/confirmed `allowed` with no leftover agent-scoped overrides).

### Step 18
**MOCK-VERIFIED ONLY** (2026-09-07) — pipeline mechanically works; mock cannot judge real extraction quality.

**Why mock is insufficient:** mock extraction only does keyword/decision-ish / entity pulls from event text. It cannot judge whether a real model correctly identifies **meaningful, non-trivial facts** from conversation nuance (what to keep vs noise, correct scope, de-duplication of paraphrases, citation to the right event). That requires real model output. Mock embeddings similarly only prove lexical overlap ranking, not semantic embedding quality.

Built:
- Table `memory_facts` (migration `0006`): scope, scope_id, fact, embedding, source_session_id, source_event_seq, status
- Extraction: `runMemoryExtraction` + `POST /api/sessions/:id/memory`; Inngest hourly `scheduled-memory-extraction`
- Retrieval: `retrieveMemoryForSession` — curated only, org-isolated, scope visibility (personal / project / team / company)
- Curation: `GET /api/org/memory`, `PATCH /api/org/memory/:id` (`curated` | `rejected`)
- UI: session **Team memory** panel with source citations; `/settings/memory` curation queue; Extract memory control

Verified (`scripts/verify-step18.ts`):
1. Session messages → extract → pending facts with source session + event seq
2. Approve company fact → retrievable
3. New session with related context → curated fact surfaced in recall
4. Personal fact for user A does **not** surface for user B; company fact does; no cross-org leak

**Infra note (not the MOCK reason):** host Postgres has no `pgvector` extension (`CREATE EXTENSION vector` unavailable). Embeddings stored as `jsonb` float[1536]; ranking is in-process cosine. When pgvector is available, migrate column to `vector(1536)` + HNSW — API unchanged.

**Scaling risk (flagged — not a correctness bug):** in-process cosine over `jsonb` embeddings does a full candidate scan per retrieval (scoped by org/status/visibility filters, then ranked in app memory). Correct today; will get slow as `memory_facts` grows into the thousands+. **Revisit before real usage scales** — either enable pgvector on the Postgres host, or move to a dedicated vector store, when `memory_facts` volume is large enough that retrieval latency is noticeably slow. Do not forget this when Phase 3 “Ask the Company” / graph retrieval lands on the same store.

**DEFERRED: Temporal migration for Manager Agent / task graphs — Inngest (or sync API + DB state) drives Step 19; Temporal when dependency workflows need long-lived signals, child workflows, or stronger execution guarantees.**

### Step 19
**MOCK-VERIFIED ONLY** (2026-09-07) — task-graph plumbing verified; mock cannot judge plan quality.

**Why mock is insufficient:** mock decomposition only proves the task-graph mechanics work (create graph → spawn child sessions → `depends_on` gating → synthesis). It cannot show whether real goal decomposition produces a **sensible, well-scoped plan**, which needs real model reasoning to judge.

Built:
- Tables `task_graphs`, `task_nodes` (migration `0008`); `title` on nodes for UX; Postgres = source of truth
- Manager Agent (`src/lib/manager-agent.ts`): Chief-of-Staff via Step 18 `retrieveMemoryForSession` → mock 3-node plan → child sessions → start ready / block dependents → complete → advance → synthesis into parent
- Inngest `manager/node.completed` advances graph idempotently (sync path also advances so verify works without Inngest CLI)
- APIs: `GET|POST /api/sessions/:id/delegate`, `POST /api/task-nodes/:id/complete`
- UI: Delegation panel on session view; timeline cards for `manager_brief` / `delegation_synthesis`

Verified (`scripts/verify-step19.ts`):
1. Goal → graph + fixed 3-node mock decomposition
2. Each node has its own `child_session_id`
3. Dependent nodes stay `blocked` until deps complete; completing a blocked node fails
4. All nodes complete → `delegation_synthesis` on parent + graph `completed`
5. Chief-of-Staff recall returns ≥1 curated Step 18 memory fact during planning

**DEFERRED (engine):** Temporal — see note under Step 18 / above. Do not start Step 20 until explicit “go”.

### Step 20
**FULLY VERIFIED** (2026-09-07) — no AI-output dependency.

Built:
- Table `guest_invites` (migration `0009`); uses existing `session_members.is_guest` / `guest_org_name` and `sessions.visibility`
- Invite: `POST /api/sessions/:id/guest-invites` (role observer|reviewer) — flips session to `client_facing`
- Magic-link redeem: `POST /api/guest/redeem/:token` sets httpOnly `mp_guest_session` cookie (HMAC). Guest users are `clerkId=guest:<inviteId>`, `orgId=null` — **not** Clerk accounts
- `requireActor` + session access: cookie scoped to **one** session; `internal_only` always denied to guests; list API returns only the invited session for guests
- UI: Invite guest panel; amber **client-facing** banner for team; `/guest/invite/[token]` + `/guest/s/[id]` guest shell

Verified (`scripts/verify-step20.ts`):
1. Invite + redeem; observer cannot `user_message.write`
2. Guest blocked from other session (cookie scope + no membership)
3. Expired token rejected
4. `internal_only` blocked for guest even on invited session id
5. Session row visibility `client_facing` for team UI distinction

No MOCK exception for this step.

### Step 21
**FULLY VERIFIED** (2026-09-07) — GitHub tool API fetch/injection; no model call; not AI-quality dependent.

Built:
- `src/lib/context-spine.ts` — keyword extract from subject → GitHub Issues Search (`in:title`) via Step 14 `getGithubAccessToken` → always appends `related_context` event at templated session create
- Hooked in `POST /api/sessions` after `seedTemplateStateEvent` only when `session_template` is set (`incident_response` / `architecture_decision`); optional `subject` body field (falls back to title / template default)
- Generic sessions never call the fetch
- UI: **Related context** panel (`related-context-panel.tsx`) on templated session views with links to GitHub issues/PRs; empty / not_connected / error states without throwing
- `related_context` hidden from main timeline scrubber (panel owns display)
- No polling/webhooks — fetch-at-creation only

Verified (`scripts/verify-step21.ts`):
1. Templated + matching subject (stubbed GitHub) → `related_context` with item title + `github.com` URL
2. Templated + no-match subject → event with `status=empty`, zero items (UI: “No related context found”)
3. Generic session → no `related_context` / no `template_state`
4. Unstubbed path returns a graceful status (`not_connected` when GitHub isn’t active for the org — this workspace had no live token at verify time)

No MOCK exception — correctness is the fetch/injection mechanism, not relevance quality of keyword matching.

### Step 22
**FULLY VERIFIED** (2026-09-07; policy scoping corrected same day) — pattern config + mechanical session wiring; no AI-output dependency.

Built:
- Table `workflow_patterns` (migration `0010`): `org_id`, `name`, `steps` jsonb (`agent_id` / `role` / `checkpoint_policy_id` / `label`), `created_from_session_id` (nullable for Step 23), `is_public`
- Session wiring columns: `sessions.workflow_pattern_id`, `sessions.attached_checkpoint_policy_ids` — attached IDs are **scaffold metadata** (which policies the pattern emphasizes); Step 10 `evaluatePolicies` always uses the **full set of active org policies** (additive baseline — patterns cannot opt out of org-wide governance)
- APIs: `GET|POST /api/org/patterns`, `GET|PATCH|DELETE /api/org/patterns/:id`, `POST /api/org/patterns/:id/spin-up`
- Spin-up: creates session with first step’s `agent_id`, records attached checkpoint policy IDs, emits `pattern_scaffold` event
- UI: `/settings/patterns` library + create form; Sessions “New session” → **From pattern**; session **Pattern scaffold** panel

Verified (`scripts/verify-step22.ts`):
1. Manual pattern with 3 steps (agent X no checkpoint → agent Y + keyword policy → reviewer role)
2. Spin-up → session `agent_id` = X, `attached_checkpoint_policy_ids` = [Y’s policy]
3. **Additive governance:** pattern-attached keyword raises checkpoint; separate org-wide keyword also raises on a pattern-created session; `evaluatePolicies` returns both when the message matches both keywords
4. Org pattern list includes the created pattern

**Design note (governance):** an earlier exclusive “attached-only” filter was rejected — that would let a pattern bypass standing org policies. Correct behavior is baseline org policies ∪ pattern scaffold (scaffold does not remove baseline).

No MOCK exception for this step. Playbook auto-extraction is Step 23.

### Step 23
**MOCK-VERIFIED ONLY** (2026-09-07) — extraction pipeline works; mock cannot judge playbook quality.

**Why mock is insufficient:** mock/mechanical extraction only records which agents were bound/used and which checkpoints actually fired, in occurrence order. It cannot judge whether a real model produces a **genuinely useful, generalized pattern** (reusable steps, right abstraction level) vs an overly literal copy of one specific run. That needs real model judgment.

Built:
- `src/lib/playbooks.ts` — `markSessionCompleted`, `mechanicalExtractSteps`, `extractPlaybookFromSession` (mock → mechanical; real → LLM JSON steps with mechanical fallback)
- APIs: `POST /api/sessions/:id/complete`, `POST /api/sessions/:id/extract-playbook` (“Make this repeatable”)
- Writes `workflow_patterns` with `created_from_session_id` set; emits `playbook_extracted` event
- UI: **Mark completed** / **Make this repeatable** on session view; extracted playbooks show in Step 22 Pattern library

Verified (`scripts/verify-step23.ts`):
1. Session with bound agent + triggered checkpoint → complete → extract
2. Library pattern steps include that agent + checkpoint policy; `created_from_session_id` set
3. Spin-up from extracted pattern reuses Step 22 wiring (correct agent + attached policies)

### Step 24
**FULLY VERIFIED** (2026-09-07) — pure aggregation over existing structured data; no AI-output dependency.

Built:
- `src/lib/analytics.ts` — org aggregations over `sessions`, `session_events`, checkpoint resolutions, take-control `role_change`s; re-surfaces Step 17 `listAgentsWithMetrics` for per-agent cost
- `GET /api/org/analytics?days=7|30|90`
- UI: `/settings/analytics` — session volume chart, checkpoint approval rate (overall + per policy), take-control count, cost totals + per-session / per-agent tables; Refresh reloads from API

Verified (`scripts/verify-step24.ts` with `shim-server-only`):
1. Seeded multi-session activity (messages/costs, approve/reject checkpoints, take-control, two agents)
2. Dashboard numbers match manual SQL-equivalent counts for the same window
3. After adding another session + cost, re-fetch reflects the new totals

No MOCK exception for this step.

---

## Post–Phase 2 product gaps (2026-09-09) — NOT Phase 3

### Invite paths (three + org join)

Documented in `src/lib/collaborator-invites.ts` header comment:

| Path | Who | Auth | Org effect | Session list |
|---|---|---|---|---|
| **Add team member** | Same-org Clerk user | Existing account | none | Sees all org sessions (existing) |
| **Invite external collaborator** | Freelancer / contractor | Clerk sign-in/up; email must match | **never** moves `users.org_id` | Membership-only (their own org + invited sessions) |
| **Invite guest** | Client, temporary | Magic-link cookie (`mp_guest_session`) | n/a | Guest cookie session only |
| **Invite to organization** (`/settings/team`) | Employee / teammate | Clerk; accept sets `users.org_id` | joins host org | Then same-org behavior |

Security verified (`scripts/verify-invites-and-types.ts`):
- External accept → `session_members.is_external=true`; org_id unchanged
- External cannot `requireSessionAccess` other host sessions by URL
- Invite forces `client_facing`; external blocked from `internal_only`
- Org invite moves teammate into host org
- Guest cookie still ignored on `requireAppUser` routes (unchanged)

UI: session side rail — Add team member / Invite external collaborator / Invite guest. Org invites: `/settings/team`.

### Session types (built-ins + custom)

- Built-ins expanded in `src/lib/session-templates.ts` (incident, architecture, bug_triage, post_mortem, code_review, product_decision, competitive_research, legal_review, client_deliverable) + Generic
- **Context Spine:** only templates with `relatedContext: true` (incident_response, architecture_decision) seed related_context
- Custom org types: table `org_session_templates`; UI `/settings/session-types`; New Session picker sections Generic | Built-in | Org custom
- Custom sessions use shared timeline + `CustomTemplatePanels` (field_defs on `template_state`)
- Session type ≠ Pattern (patterns remain agents + checkpoints)

Verified: custom type create + seed; builtins relatedContext flags; tsc clean

---

## Phase 2 — MOCK-VERIFIED ONLY (nuanced reasons)

| Step | Feature | Why mock cannot fully verify |
|---|---|---|
| 18 | Team AI Memory (2.1) | Mock extraction is keyword/heuristic pulls — cannot judge whether a real model identifies **meaningful, non-trivial facts** (keep vs noise, scope, de-dupe, correct citations). Mock embeddings only prove lexical overlap ranking, not semantic quality. |
| 19 | Delegation / Manager Agent (2.3) | Mock decomposition only proves task-graph plumbing (nodes, deps, child sessions, synthesis). Cannot show whether real goal decomposition produces a **sensible, well-scoped plan**. |
| 23 | Playbook extraction (2.8) | Mechanical extract records agents used + checkpoints fired in order — proves the pipeline. Cannot judge whether a real model yields a **useful generalized playbook** vs an overly literal copy of one run. |

(Phase 1 MOCK-VERIFIED steps 4, 7, 12, 13 remain as documented above; not restated here.)

**Phase 2 complete.** Do not start Phase 3 (Step 25+) until explicit “go”.

---

# Power-user features (Slack-inspired) verification status

Statuses (same as Phase 1/2). Built one item at a time; explicit “go” required between items and between phases. Phase C items depend on real model reasoning and will be **MOCK-VERIFIED ONLY** with a specific reason each.

| Item | Feature | Status |
|---|---|---|
| A1 | Cmd/Ctrl+K command palette | FULLY VERIFIED |
| A2 | Composer formatting shortcuts | FULLY VERIFIED |
| A3 | Mark as unread | NOT STARTED |
| A4 | Drafts persist per session, per user | NOT STARTED |
| A5 | Pinned messages strip | NOT STARTED |
| B1 | Activity / Unread view across sessions | NOT STARTED |
| B2 | Keyword notifications | NOT STARTED |
| B3 | Reminders on timeline items | NOT STARTED |
| B4 | Search filters (`from:` / `in:` / `before:` / `after:`) | NOT STARTED |
| B5 | User groups (org-scoped @mentions) | NOT STARTED |
| B6 | Sidebar sections for sessions | NOT STARTED |
| C1 | “Ask the Company” (retrieval + cited answer) | NOT STARTED — will be MOCK-VERIFIED ONLY |
| C2 | Standup / check-in bot via Delegation Chains | NOT STARTED — will be MOCK-VERIFIED ONLY |
| C3 | FAQ auto-response from curated Team Memory | NOT STARTED — will be MOCK-VERIFIED ONLY |
| D1 | Slack Tool Mesh connector | NOT STARTED |
| D2 | Second extra connector (Notion or Linear) | NOT STARTED |

**Not building (out of scope by decision):**
- Workflow Builder — Checkpoint Policies + Delegation Chains already cover governed automation; a second automation system would split where rules live.
- Message edit / delete (including soft delete) — the session event log is append-only and is the audit trail; rewriting or hiding events breaks replay, audit export, and checkpoint provenance.
- Huddles, Clips, Canvas, Lists, Schedule send, Custom status + DND, emoji-driven workflows, Polls, DND exceptions, custom emojis / giphy / expiring statuses — explicit hard-skips.

## Notes

### A1
**FULLY VERIFIED** (2026-10-07) — client navigation over existing APIs; no AI-output dependency.

Built:
- `src/components/command-palette.tsx` on shadcn `command` (`cmdk`) inside the existing Base UI `Dialog`; mounted in `AppShell`, so every `/sessions/*` and `/settings/*` page has it
- Global Cmd+K (Mac) / Ctrl+K (others) toggles the palette, including while typing in the composer; sidebar “Jump to… ⌘K” trigger for discoverability
- Groups: **Recent** (last 5 visited sessions / pages, current page excluded) → **Sessions** (from `GET /api/sessions`, most recent activity first) → **Pages** (sidebar nav + Account settings + Roles help)
- Sessions are fetched on every open, so the list respects the active workspace and RBAC exactly as the Sessions page does; recents are stored in `localStorage` per Clerk user (`mp-recent-items:<clerkId>`, id passed from the layouts’ `auth.protect()`) and only render when the session is still in the caller’s list
- Matching ranks on visible labels only (not internal ids); the top result stays highlighted while sessions load, until the user types, arrows, or hovers
- `src/components/ui/command.tsx`: dialog title/description moved inside the popup so they label the dialog and are not rendered on the page while closed

Verified (`e2e/command-palette.spec.ts`, 4 tests):
1. Ctrl/Cmd+K on `/settings/budget` → search input focused → filter by session title → Enter → `/sessions/:id`; filter “policies” → Enter → `/settings/policies`
2. Opens from inside the session composer without touching the draft; typing goes to the palette; Escape closes and returns focus to the composer; the shortcut toggles it closed
3. Recent lists visited pages and sessions, most recent first, minus the current page; top recent item is pre-selected
4. A second user’s palette never lists the first user’s session (“No matches.”)
- Browser walkthrough on the dev server (team workspace): open from sidebar/shortcut, recent + sessions + pages groups, filter, Enter to navigate

Full-suite notes (not caused by A1, fixed separately in the follow-up commit):
- `e2e/team-settings.spec.ts` “Create team lands on Team settings” still waited for `/settings/organization`; `/settings/team` is the canonical URL since the team-settings change on `main`
- `e2e/session-access.spec.ts` intermittently fails at the member/admin `implicit-access-banner` assertions — the tracked join-banner bug. Reproduced on clean `main` (same assertions) while verifying A1
- `workspace-polish` danger-zone scroll test flaked once in a full run and passed in isolation

### A2
**FULLY VERIFIED** (2026-10-07) — pure text editing in the composer; no AI-output dependency.

Built:
- `src/lib/composer-format.ts`: `toggleBold`, `toggleCodeBlock`, `toggleNumberedList` as pure functions over `{ value, start, end }`, plus `composerShortcut()` which maps a keystroke to one of them. Every helper toggles, so pressing the same shortcut twice restores the original text
- `session-view-client.tsx`: the composer is a `Textarea` instead of a single-line `Input`. **Enter** sends, **Shift+Enter** inserts a newline, and IME composition keeps Enter so confirming a candidate never sends. The box auto-grows with the draft up to `max-h-40` (10rem) and scrolls past that; `.composer` aligns to `flex-end` so Send stays on the last line
- Shortcuts: **Cmd/Ctrl+B** bold, **Cmd/Ctrl+Shift+C** code block, **Cmd/Ctrl+Shift+7** ordered list. The list and code-block shortcuts act on every line the selection touches; after a rewrite the affected text stays selected, so the toggle-off press works without reselecting. The ordered-list match keys off `event.code === "Digit7"` so it survives keyboard layouts where Shift+7 is not `&`

Verified (`e2e/composer-format.spec.ts`, 4 tests):
1. Type, Shift+Enter, type → the draft holds `line one\nline two` and the events API shows no `user_message`, proving Shift+Enter did not submit; Enter then sends exactly one event whose stored content keeps the `\n`
2. Cmd/Ctrl+B wraps a selection and unwraps it on the second press; same for Cmd/Ctrl+Shift+C fences; Cmd/Ctrl+Shift+7 numbers three lines `1.`/`2.`/`3.` and strips them again
3. The textarea grows beyond one line for a 3-line draft and caps at 160px with `scrollHeight > clientHeight` for a 40-line draft
- Browser walkthrough on the dev server: bold on a word, fence the draft (box grew 37px → 84px), number three lines, Send stayed bottom-right
- Full suite run four times across the change: 30 passed, 1 skipped (expected Handoff skip). One run in between reported three failures (`command-palette`, `part3-send` composer-block, `session-access`); all six of those specs passed immediately in isolation and the two following full runs were clean. The failing run overlapped a dev-server recompile and showed Clerk FAPI `Target page… has been closed` errors, so it reads as harness churn rather than a product regression
- `e2e/part3-send.spec.ts` composer selector updated from `form.composer input` to `form.composer textarea`
- The auto-resize effect is keyed on `draft`, so agent streaming does not force a layout read on the textarea each token

Bug found and fixed during testing: `toggleCodeBlock` re-fenced instead of unwrapping on the second press. Fencing leaves the *inner* text selected, so the fence lines sit just outside the selection; the helper only checked for fences inside it. Added the outside-the-selection check, mirroring what `toggleBold` already did.

### A2 — markdown rendering for message bodies
**FULLY VERIFIED** (2026-10-08) — deterministic rendering and sanitizing of text that already exists; no AI-output dependency.

Added because the shortcuts above emit markdown syntax, and real model replies will contain bold, lists, and fences regardless.

Built — one shared component, `src/components/message-text.tsx`:
- `react-markdown` 10 with **no** raw-HTML plugin and no `dangerouslySetInnerHTML`. Raw tags in a message render as the literal characters the author typed
- `allowedElements` is `p, br, strong, em, code, pre, ol, ul, li, blockquote, a` with `unwrapDisallowed`, so a disallowed construct keeps its text. No images (markdown image syntax degrades to its alt text, so no external fetch), no headings, no tables
- `urlTransform` is an allow-list of `http:`, `https:`, `mailto:`. Anything else — `javascript:`, `data:`, relative paths — yields an empty href, and the `a` renderer turns those into plain text. Surviving links get `target="_blank" rel="noopener noreferrer"`
- `remark-breaks` so a single newline becomes a line break. Without it CommonMark folds the newline A2's Shift+Enter produces into a space
- Code: inline spans and fenced blocks both get monospace on a `bg-black/8` wash, which reads as a darker orange on the accent-filled sent bubble and a soft gray on the cream agent bubble. Fenced blocks scroll horizontally; `break-words` wraps long unbreakable inline runs such as URLs and hashes

Used at every message-text site: the three session-view bubbles (persisted events, optimistic send, live streaming), handoff briefs, delegation synthesis, suggestions, and the Compare Branches event cards. The guest view, incident/architecture views, and timeline replay all render through `SessionViewClient`, so they inherit it.

Rendering is display-only — `eventContent()` still reads the stored payload, so the event log, replay, and the audit CSV export are untouched.

Verified (`e2e/message-markdown.spec.ts`, 5 tests):
1. Bold, an ordered list, inline code, and a fenced block all render as real elements in both the user message and the echoed mock agent reply (every assertion expects two of each)
2. A single newline renders as one `<br>` and `innerText` round-trips as `line one\nline two`
3. Inert markup: `<script>`, `<img onerror=…>`, `javascript:` and `data:` links. Asserts zero `script` and zero `img` elements, zero `javascript:`/`data:` anchors, that the unsafe links keep their text but are no longer links, that the safe link keeps `target`/`rel`, that the tags appear as typed characters, and that a stubbed `window.alert` was never called
4. A raw tag at the start of a line opens a CommonMark HTML block, so the rest of the message renders as literal text — still inert, pinned down because it is the likely paste shape
5. A 400-character code line scrolls inside its block while the bubble and the whole timeline report no horizontal overflow, and the bubble keeps its 34rem cap

Layout bugs found and fixed while testing (all pre-existing, exposed by the first wide content in a bubble):
- A long unbreakable line stretched the bubble to 3217px instead of scrolling. Three `min-width: auto` flex defaults had to be cleared, and `ChatBubbleMessage` needed `max-w-full` — the wrapper aligns bubbles with `items-start`/`items-end`, which sizes them to fit-content, and fit-content is never smaller than min-content, so `max-width` alone could not hold them
- Long inline content still widened the timeline until `break-words` was added

**Known behavior worth noting:** the mock agent echoes `Acknowledged: <message>`, which puts a leading sentence in front of a pasted fence and turns it into an inline code span rather than a block. That is the mock's echo shape, not the renderer.

#### Share dialog workspace race (found by this change, fixed here)
`e2e/session-access.spec.ts` began failing 2 of 3 runs on this branch while passing 3 of 3 on a clean tree, so the regression was real rather than harness noise.

`ShareDialog` received `personal={accessInfo?.orgKind === "personal"}`, which is `false` both for a team session and for a session whose access has not loaded yet. A personal session still carries an `orgId` (confirmed directly against the API), so nothing else distinguished the two. Adding `react-markdown` to the session view delayed hydration enough that the dialog sometimes opened before `accessInfo` arrived and rendered its team variant — team sharing controls on a personal session.

Fixed by making the unknown state explicit rather than guessing:
- `personal` is now `boolean | null`, `null` meaning "not known yet"
- While `null`, the dialog shows a short `share-loading` line; the team branches, the general-access select, the team-access row, and the owners/admins note are all gated on `personal === false` instead of `!personal`, and the access-requests poll waits too
- No permission logic changed — this only stops the dialog asserting "team" before it knows

Verified: `e2e/session-access.spec.ts` passed 4 of 4 consecutive runs after the fix, against 1 of 3 before it.

#### Full-suite stability on a fresh dev server
The scattered full-run failures seen earlier were **Clerk development-instance rate limiting**, not product or server-age problems. One run failed four specs entirely on `Too Many Requests` inside `beforeAll` user creation, which also accounts for the `Target page has been closed` errors and the status-`0` responses in earlier runs. An earlier theory that the dev server had degraded from 3 days of uptime was wrong: a freshly started server also sits at ~1.02 GB RSS within seconds, so that is Turbopack's baseline footprint.

Practical consequence: running the whole suite repeatedly in a short window will hit Clerk's limit regardless of code state. Space the runs out when verifying.

### Join banner re-sync (tracked bug, pulled forward before A2)
**FULLY VERIFIED** (2026-10-07) — event delivery and access state; no AI-output dependency.

**Root cause:** `loadAll()` read access state, then set `liveReady`, and only then did the live channel open `GET /api/sessions/:id/live`, which subscribes to Redis before sending `ready`. Everything published in that window — including `member_added` and `access_request_resolved` from an approval — was delivered to nobody, because Redis pub/sub keeps no backlog. The join banner only clears when `refreshMembership()` reports `access.source === "member"`, so a missed approval stranded it until a full reload. The same gap reopens on every reconnect (backoff 500ms doubling to 10s). The existing 4-second interval refreshes `members` only, never `access`, so nothing recovered it.

Fixed:
- `session-view-client.tsx` `onReady` now re-reads access via `refreshMembership()` alongside the existing `loadControl()` re-sync. `ready` is sent after the server subscribes, so this ordering has no gap of its own: changes before the subscription are in the fetch response, changes after it arrive on the stream.

Verified (`e2e/join-banner.spec.ts`, 2 tests):
1. Three request/approve cycles on three sessions; the banner clears within 10s each time and the header shows the granted Co-Pilot role
2. Approval published while the requester's live stream is blocked (route aborted, page reloaded with no subscription): the banner correctly stays up while disconnected, then clears once the stream reconnects
- Both tests fail with the one-line re-sync removed; cycle 1 of test 1 fails immediately, which matches the observed suite flakiness
- Full suite run three times back to back after the fix: 27 passed, 1 skipped (expected Handoff skip) each time. `e2e/session-access.spec.ts`, which failed 7 of 13 runs beforehand, passed all three
- `e2e/team-settings.spec.ts` URL expectation corrected to `/settings/team` in the same commit

**Residual risk (not fixed, lower severity):** a publish that Redis drops while the stream stays healthy still leaves stale access until the next reconnect or reload, since there is no periodic access poll. Reconnect re-sync covers the connect/reconnect gap, which was the actual failure mode here.

### Slack-parity Phase 1 — final check of the BUILT items (2026-11-04)
**FULLY VERIFIED** — view-state and access behaviour only; no AI-output dependency. Decisions were locked by the user before the work; the per-item table with commit hashes lives in `SLACK_PARITY_PROGRESS.md`.

- **Completed drafts (`1bd1044`).** A completed session no longer places the saved draft in its disabled composer. The text stays in `localStorage` (writes are held while completed, so it is not overwritten with an empty string) and comes back when the Owner reopens the session. Guests still store nothing. `e2e/composer-draft.spec.ts` 5/5.
- **Palette recents (`ad4303d`).** `mp-recent-items:<Clerk id>` is removed on all three sign-out paths, next to the draft clear. Another account's key in the same browser is left alone. `e2e/command-palette.spec.ts` 5/5.
- **Search caps (`be2937a`).** Queries over 200 characters are refused with 400 and the input stops at 200. Limit stays 50; the server fetches 51 and returns `hasMore`, and the list says "Showing the first 50 matches…". The ILIKE escape now covers `\` as well as `%`, `_`, and `!`. Content only; seat filter unchanged. `e2e/event-search.spec.ts` 8/8, `e2e/search-seat.spec.ts`.
- **Search performance.** Measured on ~500k synthetic events inside a rolled-back transaction on local Postgres (nothing kept, no `DELETE`). Without an index p95 was 284 ms and 419 ms across two runs (parallel sequential scan). With a `pg_trgm` GIN partial expression index p95 was 88 ms. Migration `0021` was approved and applied locally on 2026-11-04 (`8a70579`); `event-search` 8/8 and `search-seat` 4/4 afterwards. Neon untouched until Phase 6.
- **Unread across tabs.** Documented in `SLACK_PARITY_PROGRESS.md` only (per-tab `sessionStorage` hold). No code change.
- **XSS (#25).** `react-markdown` is imported only by `MessageText`; no `innerHTML`, `srcDoc`, `rehype-raw`, or sanitizer in `src`. Every message body on the session and compare pages renders through `MessageText`; search snippets, memory facts, and the timeline label are React text nodes. `e2e/message-markdown.spec.ts` 5/5, `e2e/composer-format.spec.ts` 3/3. No fix needed.
- **Live revocation (#9).** `guest-live-expiry` 5/5, `session-remove` 7/7, `live-stream` 7/7, `admin-access-log` 7/7, `join-banner` 2/2.
- **First-request 401 (`d8b215a`, product fix).** Right after a hard navigation the first `GET /api/sessions/:id` sometimes returns 401 (`[auth] ensureAppUserRow: no identity`) while Clerk refreshes its cookie; the page stayed on "Unauthorized" with no recovery. One 800 ms retry on 401 fixes it. This is the likely cause of the earlier "join banner still present" and "Unauthorized under the banner" flakes.
- **Branching (#10, `c6cfff6`).** Had no e2e spec. New `e2e/branching.spec.ts` 4/4: fork at an event (branch starts with 0 events, parent count unchanged), a branch-only message never reaches the parent, Observer and outsider are refused and the parent's Observer seat does not carry to the branch, the compare page renders both sides through `MessageText`, a merge is recorded in `branch_merges` with no `session_events` row, Observer cannot merge.
- **Share-dialog failure in `session-access` (explained, spec fixed in `c6cfff6`).** The "Personal share" session was created in the team org (`orgs.kind = team`), so the dialog was right to show team controls. The owner tab was still on a team session, and `requireSessionAccess` switches `users.active_org_id` back to that session's org on every poll (`maybeAutoSwitchWorkspaceForSession`), undoing the spec's API workspace switch within 2 s. Timing in the spec, not a product bug; the spec now leaves the session page first. Access rules unchanged.

### Slack-parity Phase 3 — #19 Activity inbox (2026-11-04)
**FULLY VERIFIED** — aggregation over existing state; no AI-output dependency. Commit `4b12440`, spec `e2e/activity-inbox.spec.ts` (6 tests).

- `/activity` with two sections: **Needs my action** (checkpoints whose `required_role` equals my session role, suggestions where my role may resolve, pending access requests on sessions I administer with a seat, open task nodes assigned to me) and **Unread** (sessions with a read marker and newer events). Sidebar "Activity" item shows the total; the command palette lists the page.
- One function, `getActivityInbox`: session ids come from `listSessionsForActor` (the shared list) restricted to `member` and `team` sources, then four fixed set queries over those ids. No per-session loop, no copy of the access rule in SQL.
- Rows never carry message text: a checkpoint row shows the policy name, a suggestion row shows "Suggestion to review" and the author, an access request shows requester and role. The spec asserts the private session's secret word appears nowhere in any caller's response or on the page.
- Role matrix in the spec: Reviewer sees the reviewer checkpoint; Owner and Observer do not; Owner sees the suggestion and access request; Reviewer and Observer do not; seatless team admin and a team member without view get nothing from the private session; guest 403.
- Completed session: the unread row stays, the action rows go. Reading the inbox adds no `session_events` rows.
- Deep link: rows point at `/sessions/:id#event-<id>`; timeline items now carry that id and the page scrolls to it once instead of to the bottom.

### Slack-parity Phase 3 — #2 Ask (2026-11-04)
**MOCK-VERIFIED ONLY** for retrieval and the demo card; **LIVE-UNVERIFIED** for the model answer. Commit `defe69d`, spec `e2e/ask.spec.ts` (6 tests).

- `/ask` (sidebar and palette entry) and `POST /api/ask`. Sources are events the caller can already read (sessions from `listSessionsForActor`, `member`/`team` sources only), handoff briefs, and curated memory facts (never pending or rejected; personal facts only for their owner). Every source carries a `[n]` citation, session title, date, excerpt rendered through `MessageText`, and a link to the event.
- Mock mode (`MOCK_AI_RESPONSES` not `"false"`): no generated prose. The card is headed "Demo response" with the note "Answer summaries need a live model." and the ranked sources. The spec asserts `answer` is null.
- Live mode (not run): one `generateText` call over the retrieved passages; the answer is accepted only when every sentence ends with a citation that exists, otherwise the response falls back to results only. The org soft-lock check runs before the call. Cost is returned to the caller but not persisted (no table for it; raised as a Phase 3 question).
- Role matrix in the spec: Owner sees both sessions, the curated fact and their personal fact; a seat Observer sees the private session's text but not the Owner's personal fact; a seatless team admin gets no message content from any session (same rule as search) and does see curated company facts; guest 403. Short or over-long questions 400; 21st question in a minute 429 for that user only; no `session_events` rows added.

### Slack-parity Phase 3 — #16 Connectors: Linear, Slack, Notion (2026-11-04)
**LIVE-UNVERIFIED** (no OAuth credentials or Slack webhook in this environment). Everything below is verified with stubbed HTTP and recorded fixtures. Commit `5d7d6c0`, spec `e2e/connectors.spec.ts` (8 tests).

- One connector interface (`src/lib/connectors/`): registry of scopes / reads / writes, a single HTTP path that records rate limits (`rate_limited_until`, honoured on later calls), revocations (`revoked_at`), and errors (`last_error`), and the encrypted `auth_config` envelope for every secret. The webhook URL and tokens never appear in any API response (asserted).
- Tool Mesh: Restricted switches a connector off for agents, for creation-time lookups, and for Slack notices. Reads at session creation run only when Allowed. Writes always wait for a checkpoint; the approved action runs from `resolveCheckpoint`, a rejected one never runs (asserted via `agent_tool_call` counts).
- Linear: demo fixtures surface `OPS-142` for the subject "payment latency" in an incident session; requesting an issue answers 202 with the checkpoint and pauses the session; Observer 403; approve → `agent_tool_call` with `result.issue.identifier = OPS-201`, shown in the timeline; Restricted → 403 before any checkpoint; after revoke → 409 "connect first".
- Slack: member cannot connect (403); non-Slack URL refused (400); test message refused while Restricted (403) and nothing is received; once Allowed, checkpoint and handoff notices arrive with a link and without the session title; with the title option on, the title appears; the handoff toggle mutes; a 429 with `Retry-After` sets the rate-limit window and later sends are skipped (429) and badged on the settings page; a 500 is recorded as the last error; a good send clears it.
- Notion: demo fixtures surface "Payment latency incident runbook"; unrelated pages are not shown; Restricted → skipped with a visible "restricted" pill.
- Only existing event types are written (`related_context`, `checkpoint_raised`, `checkpoint_resolved`, `agent_tool_call`, …); asserted on the test session.
- Not verified: real Linear / Notion OAuth exchanges and the Linear revoke endpoint, real `hooks.slack.com` delivery, live rate-limit headers from the providers. Env vars and redirect URLs are listed in `SLACK_PARITY_PROGRESS.md`.
