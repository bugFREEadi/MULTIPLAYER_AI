"""Additional handbook chapters grounded in the working tree.

Imported by generate_pdfs.py. Does not modify application source.
"""

from __future__ import annotations

import os
import re
from reportlab.lib.units import inch
from reportlab.platypus import Spacer

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def api_rows():
    root = os.path.join(REPO, "src", "app", "api")
    rows = []
    for dirpath, _, files in os.walk(root):
        if "route.ts" not in files:
            continue
        path = os.path.join(dirpath, "route.ts")
        text = open(path, encoding="utf-8").read()
        rel = "/api" + path[len(root) : -len("/route.ts")]
        rel = rel.replace("[", ":").replace("]", "")
        methods = re.findall(r"export async function (GET|POST|PUT|PATCH|DELETE)", text)
        if "serve(" in text or "inngest" in path:
            methods = methods or ["GET/POST/PUT"]
        checks = []
        for name in (
            "requireWorkspaceAdmin",
            "requireSessionPermission",
            "requireSessionAccess",
            "requireActor",
            "requireAppUser",
        ):
            if name in text:
                checks.append(name)
        if not checks:
            checks.append("see route — no shared helper name found")
        rows.append([", ".join(methods) or "?", rel, ", ".join(checks)])
    rows.sort(key=lambda r: r[1])
    return rows


def chapters(h1, h2, h3, P, bullets, code, table):
    story = []
    story += [
        h1("21. File-by-file reverse engineering"),
        P("This chapter explains the modules an interviewer is most likely to open. Line counts are from the working tree. Responsibilities were checked in the file, not inferred from the filename."),
        h2("src/lib/sessions/events.ts"),
        P("This file is the only sequencing path for the timeline. appendSessionEvent accepts sessionId, eventType, actorId, actorType, payload, and optional tokenUsage and costUsd. It returns the inserted row."),
        P("Execution: open a transaction; SELECT the sessions row FOR UPDATE; 404 if missing; 409 if status is completed and the type is user_message, agent_message, or suggestion; read max(sequence_number); next sequence is max(that max, forked_from_event_seq or 0) plus one; insert; commit; then publishSessionEvent. Publish happens after commit, so a Redis failure cannot roll back the row."),
        P("listSessionEvents walks parent sessions, keeps inherited events with sequence at or before the fork, appends this session's own events, dedupes by id, and sorts by sequence. A since argument drops events at or below that sequence. Complexity is proportional to the visible timeline plus one query per ancestor."),
        P("Edge cases: a branch with no local events still shows parent history up to the fork. A completed session can still receive other event types, because the completed guard lists only three types. Concurrent writers on one session wait on the row lock. Different sessions do not share that lock."),
        h2("src/lib/sessions/session-access.ts — getSessionAccess"),
        P("Input: app user, session id, optional guest session id. Output: an access object with canView, role, source, and flags such as notFound or requestAccess."),
        P("Order actually coded: missing session is not found. A guest whose cookie is scoped to another session is not found. A guest on an internal_only session is denied. An explicit membership wins, except guest or external members on internal_only sessions. A guest with no membership is denied. A personal workspace without a seat is not found. A team member who is not in the org is not found. A team owner or admin without a seat gets source team_admin and synthetic role observer. A team-visible session grants source team with normalizeTeamRole. Otherwise a teammate may request access."),
        P("Why seat wins: a person who is both a member and an admin is treated as the member role they were given. Admin view is the fallback for people with no seat. Search, Ask, and Activity later keep only source member or team, so a seatless admin view does not become a content search grant."),
        h2("src/lib/auth.ts"),
        P("resolveIdentity prefers a Clerk session. If Clerk is absent, ALLOW_DEV_AUTH exactly equal to true allows header x-dev-clerk-id. The function does not check NODE_ENV. requireAppUser upserts the users row and workspace setup. requireActor can also resolve a guest cookie. API routes that forget these helpers are not saved by src/proxy.ts."),
        h2("src/proxy.ts"),
        P("Next.js 16 proxy, not middleware.ts. It runs Clerk middleware, leaves /help/roles public, and redirects a signed-in user with incomplete onboarding to /onboarding. It skips /api, sign-in, sign-up, onboarding, and post-auth. It does not call auth.protect for APIs. The file comment says API auth stays on handlers because this proxy can talk to Postgres, which Edge middleware could not."),
        h2("src/lib/permissions.ts"),
        P("ROLE_CAPABILITIES is the session matrix the server says it enforces today. Roles are owner, pilot, co_pilot, reviewer, observer, and auditor. message.send is conditional on holding controller_user_id, including for the owner. Checkpoint resolve is conditional on the policy's required_role matching the caller's role. members.invite is owner-only in this matrix."),
        h2("src/lib/sessions/send-block.ts"),
        P("assertCanSendUserMessage is the send gate used by the stream route. classifySendBlock maps known AuthError texts onto UI codes: not a member, role cannot send, paused checkpoint, not controller, budget. A completed session is a 409. The UI composer uses related client state, but a direct POST still hits the server."),
        h2("src/app/api/sessions/[id]/events/route.ts and stream/route.ts"),
        P("GET events requires requireActor and requireSessionAccess, then listSessionEvents with optional since. POST events also uses requireActor, so a guest actor can reach postUserMessage; the send rules inside that function still apply. POST stream uses requireAppUser, not requireActor, and maxDuration 60. Stream body is { prompt }. Events body is { event_type, payload }. Both eventually append through the same sequencer."),
        h2("src/lib/agent-loop.ts"),
        P("Mock mode builds a canned reply. Live mode calls Anthropic through the Vercel AI SDK: generateText for the buffered path and streamText for the streaming path. A non-anthropic modelProvider throws. The live path shown in this file does not run a tool-calling loop. History passed to the model is the session transcript of user and agent messages."),
        h2("src/lib/realtime.ts"),
        P("One shared publisher connection. Each SSE subscriber needs its own Redis connection because SUBSCRIBE monopolizes the socket. Channel name is session:{id}. Access changes increment session-access-gen:{id} before publishing access_changed, so a later event can notice the generation moved and re-check access."),
        h2("src/lib/ask/ask.ts and src/app/api/ask/route.ts"),
        P("The route refuses guests with 403. Questions must be 3 to 300 characters. Rate limit is 20 per user per minute. Retrieval lists sessions the actor can read, then ILIKE-matches words in message content or handoff summary, plus curated memory. Mock mode returns sources and no prose. Live answers must cite every sentence or the prose is dropped. Ask does not write session_events."),
        h2("src/components/message-text.tsx"),
        P("The only markdown renderer for message bodies. Allowed elements are p, br, strong, em, code, pre, lists, blockquote, and a. Links must be http, https, or mailto. There is no rehype-raw and no dangerouslySetInnerHTML. The stored payload keeps the original text."),
        h2("src/db/index.ts"),
        P("Refuses to start without DATABASE_URL. Outside production, the hostname must be localhost, 127.0.0.1, or ::1 unless ALLOW_REMOTE_DATABASE is 1. The error prints the hostname only. postgres.js is created with prepare: false, then wrapped by Drizzle."),
        h2("src/lib/embeddings.ts"),
        P("mockEmbedText hashes tokens into a 1536-dimension vector and L2-normalizes it. This is lexical overlap, not a model embedding. The live embedding provider is not wired; when mock AI is off the code still uses this function."),
        h2("src/inngest/functions.ts"),
        P("Five functions: scheduled handoffs every 3 hours, control expiry every minute, budget flags hourly, memory extraction at minute 15 of each hour, and an event handler for manager/node.completed. On-demand handoff does not require Inngest."),
        h2("src/app/sessions/[id]/session-view-client.tsx"),
        P("About 4,700 lines. It owns timeline state, composer, control, checkpoints, suggestions, and live merge. An interviewer should hear that the file is too large and that the server remains the authority. Splitting it must keep event order, live ingest, and composer blocking coordinated."),
        h1("22. Complete API catalog"),
        P("Every src/app/api route file is listed. The auth column is the helper names present in that file. Presence of a helper is not a full authorization proof: some routes call requireAppUser and then check org role inside a library function, and some routes call requireAppUser without an Owner/Admin check. Use the route file before claiming a specific status code."),
    ]
    rows = api_rows()
    story.append(P(f"Routes catalogued: {len(rows)}.", "Caption"))
    for i in range(0, len(rows), 28):
        story.append(table(["Methods", "Path", "Helpers named in the file"], rows[i : i + 28], [1.3 * inch, 3.3 * inch, 2.3 * inch]))
        story.append(Spacer(1, 8))
    story += [
        h2("How to read the gaps"),
        P("POST /api/guest/redeem/:token has no requireAppUser, which is correct: the magic link is the credential. /api/inngest is served for the job runner, not for browsers. PATCH /api/org/tools/:id calls requireWorkspaceAdmin only when the body contains settings. A permission change or DELETE disconnect checks requireAppUser and the active workspace, not Owner/Admin. PUT /api/org/budget and POST /api/org/agents likewise start with requireAppUser and the active workspace. Newer Linear and Notion connect routes do call requireWorkspaceAdmin."),
        h2("Representative payloads"),
        code(
            "POST /api/sessions/:id/events\n"
            '{ "event_type": "user_message", "payload": { "content": "Database latency doubled" } }\n'
            "201 with the postUserMessage result\n\n"
            "POST /api/sessions/:id/stream\n"
            '{ "prompt": "Database latency doubled" }\n\n'
            "POST /api/ask\n"
            '{ "question": "What caused the latency spike?" }\n'
            "Guest caller: 403\n\n"
            "GET /api/sessions/:id/events?since=12\n"
            "400 if since is not a non-negative integer"
        ),
        h1("23. Schema fields that interviews probe"),
        P("schema.ts exports 26 tables. Primary keys are uuids except composite keys and budget_limits, whose org id is the primary key. Foreign keys are declared with references(). There is no ON DELETE cascade discussion in the excerpts used here; do not invent cascade behavior without reading the SQL."),
    ]
    story.append(table(
        ["Table", "Key fields", "Integrity"],
        [
            ["users", "clerk_id unique, active_org_id, onboarding fields", "Identity is Clerk id, not email"],
            ["org_memberships", "org_id, user_id, org role", "Primary key (org_id, user_id)"],
            ["sessions", "org_id, status, general_access, controller_user_id, parent_session_id, forked_from_event_seq", "Branch is a self-reference"],
            ["session_members", "role, is_guest, is_external, last_seen_at, last_active_at", "Primary key (session_id, user_id)"],
            ["session_events", "sequence_number, event_type, actor, jsonb payload, cost_usd", "Unique and indexed (session_id, sequence_number)"],
            ["control_requests", "status, expires_at", "Indexed by session and status"],
            ["checkpoint_policies", "trigger_type, trigger_config, required_role, active", "Indexed by org and active"],
            ["connected_tools", "tool_name, auth_config, permission-related state", "Unique (org_id, tool_name)"],
            ["memory_facts", "status, scope, embedding jsonb", "Indexed by org and status"],
            ["guest_invites", "token unique, session_id", "Token stored as the unique text value"],
            ["session_read_markers", "last read sequence", "Primary key (session_id, user_id)"],
            ["admin_session_views", "admin view log", "Separate from the timeline"],
        ],
        [1.6 * inch, 3.3 * inch, 2.0 * inch],
    ))
    story += [
        Spacer(1, 8),
        P("Invite tokens for guest, collaborator, and org invites are unique text columns. The schema does not show a hash column. Say the token is stored and unique. Do not claim hashing unless a later code read shows it."),
        P("Migrations 0022 through 0027 add user_notifications, keyword and mute tables, org user groups, saved items, session_pins, and standup tables. Those names are not exported from schema.ts and no src module was found reading them."),
        h1("24. Security findings, one by one"),
    ]
    story.append(table(
        ["Topic", "What the code does", "Interview stance"],
        [
            ["Authentication", "Clerk session, else optional dev header, else guest cookie on session routes", "Name all three paths"],
            ["Authorization", "getSessionAccess plus role capabilities", "UI hiding is not the control"],
            ["Dev auth", "ALLOW_DEV_AUTH=true is enough; no production check in auth.ts", "High severity gap"],
            ["Guest cookie", "httpOnly, SameSite lax, Secure when NODE_ENV is production", "Token column is unique plaintext in schema"],
            ["XSS", "MessageText allow-list; search snippets are text", "Do not claim a site-wide sanitizer"],
            ["SQL injection", "Drizzle parameters; Ask escapes LIKE wildcards", "Raw SQL still needs the same care"],
            ["CSRF", "SameSite lax on the guest cookie; no separate CSRF module found", "Do not invent a token library"],
            ["Secrets", "AES-GCM envelope for connector config; production requires the key", "Never recite key material"],
            ["RLS", "Enabled in early SQL, no policies found", "App authorization is TypeScript"],
            ["Admin gaps", "Several org writes check membership only", "Name the route, do not generalize"],
            ["Rate limit", "Ask 20/min; connector backoff on the tool row", "No global API limiter"],
            ["Append-only", "Application inserts only", "No database trigger"],
        ],
        [1.3 * inch, 3.2 * inch, 2.4 * inch],
    ))
    story += [
        Spacer(1, 8),
        h2("How ALLOW_DEV_AUTH could be abused"),
        P("If a deployment leaves the flag true, a request with no Clerk session and header x-dev-clerk-id is treated as that identity. Reproduction in an interview is conceptual: show resolveIdentity. The fix is to refuse the flag unless NODE_ENV is not production, and to keep the deployment flag unset. README already says to turn it off; the code does not enforce that."),
        h2("How a member could change a tool permission"),
        P("PATCH /api/org/tools/:id with { permission } does not call requireWorkspaceAdmin. A signed-in member of the active workspace reaches setToolPermission. Settings updates on the same route do call requireWorkspaceAdmin. The fix is to require Owner or Admin for permission changes and disconnect, matching the newer connector routes."),
        h1("25. Failure scenarios"),
        P("These are reasoning scenarios. The repository contains no load-test numbers."),
    ]
    story += bullets([
        "100 users: one Next process, local or hosted Postgres, and Redis pub/sub is a plausible fit. Measure before quoting latency.",
        "10,000 live sessions: SSE connections and one Redis subscriber connection per stream become the first resource to measure, then history reads.",
        "100,000 users: paginate timelines, move model calls off the request, and stop summing a month of events on every budget check without an index plan.",
        "One slow API: the stream route holds the request for the model call, with maxDuration 60. A slow Anthropic call occupies that request.",
        "Postgres down: the product cannot authorize or read history. Redis cannot replace it.",
        "Redis down: append can still commit. Live clients miss the push and must refetch events. Publish errors are logged.",
        "Anthropic down: live turns fail. Mock mode is a configuration, not an automatic failover.",
        "Two writers: the session row lock serializes appends. Control take uses an expected controller id on the non-owner path.",
        "Background job failure: Inngest functions are separate from the request. Memory extraction catches per-session failures when live mode returns 501.",
    ])
    story += [
        h1("26. Project defense, with weak and ideal answers"),
        h2("Why PostgreSQL?"),
        P("Weak: it is the standard database. Better: sessions, memberships, and events are relational. Ideal: sequence uniqueness, membership primary keys, and FOR UPDATE are the reasons this code is written for SQL. MongoDB could store the same facts, but the current transactions and joins would have to be rebuilt."),
        h2("Why is the proxy not protecting APIs?"),
        P("Weak: middleware handles auth. Better: layouts protect pages. Ideal: proxy.ts explicitly leaves API auth to handlers, and some routes use requireActor so guests work. The cost is that a new route can be public if the author forgets the check."),
        h2("Why can an admin open a private session?"),
        P("Weak: admins can see everything. Ideal: a seatless team admin gets a synthetic observer view, and the view is logged. Search, Ask, and Activity still exclude source team_admin, so message text is not returned by those features. Opening the page and searching the org are different grants."),
        h2("What is the biggest weakness?"),
        P("Weak: none. Ideal: production safety is incomplete. Dev auth is not code-blocked, several settings writes are not admin-only, live AI is only partly verified, Ask cost is not stored, and timelines are read in full. I would fix the auth guard and admin checks before adding features."),
        h2("Did you implement notifications?"),
        P("Ideal: no. The SQL tables exist from migrations 0022 onward. There is no product reader. Schema is not a feature."),
        h1("27. Bug and debt register"),
        P("Application source was not changed for this study. Each item is a finding to explain, not a patch already shipped."),
    ]
    story.append(table(
        ["Severity", "Finding", "Reproduce or inspect", "Fix direction"],
        [
            ["High", "Dev auth ignores NODE_ENV", "Read resolveIdentity in auth.ts", "Refuse the flag in production"],
            ["High", "Budget PUT has no org-role check in the route", "PUT /api/org/budget as a member", "Require Owner or Admin"],
            ["High", "Agent create has no org-role check in the route", "POST /api/org/agents as a member", "Require Owner or Admin"],
            ["Medium", "Tool permission PATCH and DELETE are not admin-only", "PATCH permission as a member", "Call requireWorkspaceAdmin"],
            ["Medium", "Memory curation PATCH is membership-only at the route", "PATCH /api/org/memory/:id", "Decide and enforce who may curate"],
            ["Medium", "Checkpoint policy POST is membership-only at the route", "POST /api/org/checkpoint-policies", "Require Owner or Admin if that is the product rule"],
            ["Medium", "Ask cost is not persisted", "Live Ask returns usage; budget sums events", "New usage table"],
            ["Medium", "Embeddings stay mock when live AI is on", "Read embeddings.ts", "Wire a real provider or keep the warning honest"],
            ["Low", "GitHub search uses fetch, not connectorRequest", "context-spine.ts", "Share rate-limit recording"],
            ["Low", "Invite tokens stored unique, not shown hashed", "schema token columns", "Hash at rest if threat model requires it"],
            ["Low", "Session client is one large file", "session-view-client.tsx", "Split without duplicating access rules"],
            ["Info", "0022-0027 tables unused by src", "Compare SQL to schema.ts", "Either implement or stop migrating unused tables"],
        ],
        [0.75 * inch, 2.3 * inch, 2.1 * inch, 1.75 * inch],
    ))
    story += [
        Spacer(1, 8),
        h2("Improved guard, proposed, not applied"),
        code(
            "// Proposed only. Not present in auth.ts today.\n"
            "if (process.env.ALLOW_DEV_AUTH === \"true\") {\n"
            "  if (process.env.NODE_ENV === \"production\") return null;\n"
            "  // existing header lookup\n"
            "}"
        ),
        P("Interview question from this finding: why is a README warning not enough? Answer: configuration drift is normal. The process that accepts the header must refuse it when the runtime says production."),
        h1("28. Algorithms and practice problems"),
        h2("Used in the code"),
        P("Sequence allocation: lock, aggregate max, add one. With the unique index on (session_id, sequence_number), the max lookup is index-supported. The important cost is lock wait, not the arithmetic."),
        P("Branch merge on read: recursive parent load, filter, hash map dedupe, sort. Time O(n log n) in visible events after the ancestor queries. Space O(n)."),
        P("Ask ranking: count how many query words match with ILIKE, then sort. The SQL expression is linear in candidate messages times query words. LIKE wildcards in the user question are escaped."),
        P("Mock embedding: for each token, two hash buckets are incremented, then the vector is normalized. Tokenization is a split on non-alphanumerics. This is O(tokens * token length) and produces 1536 floats."),
        h2("Problem: next sequence"),
        P("Given the current max sequence and a fork floor, return the next sequence. Brute force without a lock can duplicate. The project solution locks the session row. Dry run: max 4, fork floor 0, next is 5. Branch with no local events, fork floor 12, next is 13."),
        h2("Problem: visible branch timeline"),
        P("Parent events 1..5, fork at 3, child events numbered 4 and 5 locally would be wrong; the child starts after the fork floor. Visible timeline is parent 1..3 plus the child's own later events. Copying parent rows would work but is not what listSessionEvents does."),
        h2("Problem: cite-check an answer"),
        P("answerIsFullyCited checks that every sentence cites a retrieved source index. Brute force: show the model text and hope. The project drops uncited prose. Dry run: two sources, answer 'Latency rose [1].' passes. 'Latency rose.' fails and the UI keeps sources only."),
        h1("29. Abbreviations and terms"),
    ]
    story += bullets([
        "API: HTTP route handler under src/app/api.",
        "SSE: Server-Sent Events, used by GET /api/sessions/:id/live.",
        "CAS: compare-and-swap style take, using the expected controller id.",
        "RBAC: role-based access control, org role plus session role.",
        "ORM: Drizzle maps TypeScript to SQL.",
        "GIN / trigram: the message-search index added in migration 0021.",
        "HMAC: guest cookie signing in guest-auth.",
        "AES-GCM: connector secret envelope in crypto-secrets.",
        "Soft-lock: budget state that refuses new work with 402.",
        "501: used when mock mode is off and a live implementation is missing, including memory extraction and manager decompose.",
        "402: budget refusal. 403: authenticated but not allowed. 404: missing or hidden. 409: paused or completed. 429: Ask rate limit.",
    ])
    story += [
        h1("30. How to study this repository"),
        P("Read getSessionAccess, appendSessionEvent, and MessageText first. Then post one message in mock mode and follow the event rows. Then try the same action as an observer and confirm the server refuses it. Finally read one org settings route and check whether it requires Owner or Admin. That sequence shows the product, the audit log, the access rule, and the remaining gaps."),
    ]
    return story
