#!/usr/bin/env python3
"""Generate interview-preparation PDFs. Does not modify application source."""

from __future__ import annotations

import os
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    BaseDocTemplate,
    CondPageBreak,
    Frame,
    KeepTogether,
    ListFlowable,
    ListItem,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

OUT = os.path.dirname(os.path.abspath(__file__))
NAVY = colors.HexColor("#1c2a3a")
ORANGE = colors.HexColor("#c45c26")
CREAM = colors.HexColor("#f7f1e8")
RULE = colors.HexColor("#d9cfc2")
MUTED = colors.HexColor("#5c564e")


def styles():
    s = getSampleStyleSheet()
    s.add(ParagraphStyle(name="CoverKicker", fontName="Times-Bold", fontSize=11, textColor=ORANGE, alignment=TA_CENTER, tracking=1.2, spaceAfter=8))
    s.add(ParagraphStyle(name="CoverTitle", fontName="Times-Bold", fontSize=26, leading=32, textColor=NAVY, alignment=TA_CENTER, spaceAfter=10))
    s.add(ParagraphStyle(name="CoverSub", fontName="Times-Italic", fontSize=12, leading=16, textColor=MUTED, alignment=TA_CENTER, spaceAfter=6))
    s.add(ParagraphStyle(name="H1", fontName="Times-Bold", fontSize=16, leading=20, textColor=NAVY, spaceBefore=16, spaceAfter=8))
    s.add(ParagraphStyle(name="H2", fontName="Times-Bold", fontSize=13, leading=17, textColor=ORANGE, spaceBefore=12, spaceAfter=6))
    s.add(ParagraphStyle(name="H3", fontName="Times-Bold", fontSize=11.5, leading=15, textColor=NAVY, spaceBefore=8, spaceAfter=4))
    s.add(ParagraphStyle(name="Body", fontName="Times-Roman", fontSize=10, leading=13.5, alignment=TA_JUSTIFY, spaceAfter=6))
    s.add(ParagraphStyle(name="BulletBody", fontName="Times-Roman", fontSize=10, leading=13.2, leftIndent=12, spaceAfter=2))
    s.add(ParagraphStyle(name="CodeBlock", fontName="Courier", fontSize=8, leading=10.5, textColor=NAVY, backColor=CREAM, leftIndent=4, rightIndent=4, spaceBefore=4, spaceAfter=8))
    s.add(ParagraphStyle(name="Caption", fontName="Times-Italic", fontSize=8.5, leading=11, textColor=MUTED, spaceAfter=8))
    s.add(ParagraphStyle(name="Footer", fontName="Times-Roman", fontSize=8, textColor=MUTED))
    s.add(ParagraphStyle(name="TOCEntry", fontName="Times-Roman", fontSize=10.5, leading=15, textColor=NAVY))
    s.add(ParagraphStyle(name="Q", fontName="Times-Bold", fontSize=10, leading=13, textColor=NAVY, spaceBefore=8, spaceAfter=3))
    s.add(ParagraphStyle(name="A", fontName="Times-Roman", fontSize=9.5, leading=12.5, alignment=TA_JUSTIFY, spaceAfter=4))
    s.add(ParagraphStyle(name="Small", fontName="Times-Roman", fontSize=8.5, leading=11, textColor=MUTED))
    return s


S = styles()


def header_footer(canvas, doc, title):
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(0, letter[1] - 28, letter[0], 28, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Times-Roman", 8)
    canvas.drawString(0.7 * inch, letter[1] - 18, title)
    canvas.setFillColor(ORANGE)
    canvas.rect(0, 0, letter[0], 26, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Times-Roman", 8)
    canvas.drawString(0.7 * inch, 10, "Interview study material  ·  claims verified against source")
    canvas.drawRightString(letter[0] - 0.7 * inch, 10, f"{doc.page}")
    canvas.restoreState()


def P(text, style="Body"):
    return Paragraph(text, S[style])


def bullets(items):
    flow = []
    for item in items:
        flow.append(P("•  " + item, "BulletBody"))
    flow.append(Spacer(1, 6))
    return flow


def code(text):
    return Preformatted(text, S["CodeBlock"])


def table(headers, rows, col_widths=None):
    head = [Paragraph(f"<b>{h}</b>", S["Small"]) for h in headers]
    data = [head]
    for row in rows:
        data.append([Paragraph(str(c), S["Small"]) for c in row])
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("BACKGROUND", (0, 1), (-1, -1), colors.white),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, CREAM]),
                ("GRID", (0, 0), (-1, -1), 0.3, RULE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    # header text is white via TEXTCOLOR but Paragraph uses Small which is muted.
    # Rebuild header as white paragraphs.
    white = ParagraphStyle("th", parent=S["Small"], textColor=colors.white, fontName="Times-Bold")
    data[0] = [Paragraph(h, white) for h in headers]
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, CREAM]),
                ("GRID", (0, 0), (-1, -1), 0.3, RULE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return t


def h1(text):
    return P(text, "H1")


def h2(text):
    return P(text, "H2")


def h3(text):
    return P(text, "H3")


def build(path, title, story):
    doc = SimpleDocTemplate(
        path,
        pagesize=letter,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.5 * inch,
        title=title,
        author="Project reverse-engineering study pack",
    )
    doc.build(
        story,
        onFirstPage=lambda c, d: header_footer(c, d, title),
        onLaterPages=lambda c, d: header_footer(c, d, title),
    )


# ---------------------------------------------------------------------------
# Question bank. Each tuple: question, testing, answer, simple, example, refs, followup, followup_answer, mistake
# ---------------------------------------------------------------------------

def Q(q, testing, answer, simple, example, refs, follow, follow_a, mistake):
    return dict(q=q, testing=testing, answer=answer, simple=simple, example=example, refs=refs, follow=follow, follow_a=follow_a, mistake=mistake)


LEVELS = []


def add_level(name, items):
    LEVELS.append((name, items))


add_level(
    "Level 1 — Fundamentals",
    [
        Q("What is this application?", "Whether you can name the product without marketing fluff.", "Multiplayer AI is a governed collaborative workspace: teams run AI-assisted sessions with roles, control of who may drive the agent, checkpoints, budgets, and an append-only event log.", "People work with an AI together, and the product records who did what.", "A session has an Owner, a Pilot who currently holds control, and Observers who can watch.", "README.md; src/lib/permissions.ts", "Is this a chatbot?", "No. A chatbot is one user and one model. This adds multi-user seats, control modes, and an audit trail.", "Calling it a ChatGPT clone."),
        Q("What is a session?", "Core domain object.", "A row in sessions plus members, a controller, a control mode, and a sequence of session_events. Branches point at a parent and a fork sequence.", "A session is one shared work room with a timeline.", "Creating a session inserts the creator as owner and sets controller_user_id to that user.", "src/db/schema.ts sessions; src/lib/sessions/sessions.ts createWorkspaceSession", "What statuses exist?", "active, paused_checkpoint, completed are the statuses the code treats specially. Completed blocks new user/agent messages and suggestions.", "Saying sessions are just chat threads with no lifecycle."),
        Q("What is an event?", "Append-only model.", "A session_events row: session_id, sequence_number, event_type, actor, jsonb payload, optional token usage and cost. Application code inserts only.", "The timeline is a numbered log, not editable messages.", "A user message and the mock agent reply are two events.", "src/lib/sessions/events.ts appendSessionEvent", "Can a user edit a message?", "Not in this codebase. There is no update or delete path for session_events in src/.", "Inventing soft-delete."),
        Q("What does sequence_number mean?", "Ordering.", "A per-session integer assigned under a row lock. Unique with session_id. Branches continue after the fork sequence without copying parent rows.", "It is the timeline order.", "If the parent forked at 12, the branch's first own event is 13.", "appendSessionEvent", "What if two inserts race?", "FOR UPDATE on the sessions row serializes writers. The unique constraint is the backstop.", "Saying Redis assigns the sequence."),
        Q("Frontend vs backend in this repo?", "Architecture basics.", "One Next.js app. Pages and React clients are the frontend. Route handlers under src/app/api plus src/lib are the backend. There is no separate Express server.", "Same process serves UI and API.", "POST /api/sessions/:id/events is a route handler that calls lib functions.", "src/app/api; package.json", "Why not a separate API service?", "The current scale and team size fit a modular monolith. That is a recommendation, not a claim that microservices were evaluated in a design doc.", "Claiming the repo is microservices because Inngest exists."),
        Q("What is Next.js App Router here?", "Framework.", "src/app maps folders to routes. page.tsx renders UI. route.ts handles HTTP. layout.tsx wraps auth and the shell.", "Folders are URLs.", "src/app/sessions/[id]/page.tsx is the session page.", "src/app", "Is middleware.ts used?", "No. Next 16 uses src/proxy.ts. The proxy comment says it replaced middleware so it can talk to Postgres.", "Saying the app uses Pages Router."),
        Q("What is Clerk doing?", "Authn.", "Clerk signs users in. The app stores its own users row keyed by unique clerk_id. Clerk Organizations are not used; workspaces are orgs and org_memberships.", "Clerk proves identity. The app decides permissions.", "requireAppUser upserts the users row, then ensures a personal workspace.", "src/lib/auth.ts", "Does Clerk store session roles?", "No. Session roles live in session_members.", "Confusing Clerk orgs with app orgs."),
        Q("Authentication vs authorization, using this app?", "Security vocabulary.", "Authentication is proving who you are (Clerk session or guest cookie). Authorization is what that identity may do (session role, org role, control, tool permission).", "Who you are, then what you may do.", "An Observer is authenticated and authorized to view, not to send.", "src/lib/auth.ts; src/lib/rbac.ts", "Can a signed-in user read any session?", "No. getSessionAccess decides. A private session without a seat returns request_access or 404 depending on the path.", "Stopping at 'we use Clerk'."),
        Q("What is PostgreSQL used for?", "Persistence.", "System of record: users, orgs, sessions, events, memberships, budgets, tools, memory. Local dev requires localhost. Production is documented as Neon, not verified live in this study.", "All durable state is SQL.", "session_events.payload is jsonb.", "src/db/index.ts; MIGRATIONS.md", "Why not MongoDB?", "The domain is relational and transactional: memberships, unique sequences, foreign keys. A document store would push those guarantees into application code.", "Saying Postgres was chosen because it is popular, with no relation to the access model."),
        Q("What is Redis used for?", "Realtime.", "Pub/sub fan-out of session events and access signals. It is not the source of truth. If publish fails, the event is already committed in Postgres.", "Redis tells open browsers that something changed.", "Channel session:{id}.", "src/lib/realtime.ts", "What if Redis is down?", "Writes can still succeed; live clients miss the push and must reload or gap-fill from GET /events.", "Saying Redis stores messages."),
        Q("What is SSE?", "Transport.", "Server-Sent Events: a long-lived HTTP response that streams named events. The live route uses it. The client uses fetch, not EventSource, so cookies are sent.", "The server pushes timeline updates.", "GET /api/sessions/:id/live emits ready, session_event, ping, access_revoked.", "src/app/api/sessions/[id]/live/route.ts; src/hooks/use-session-live.ts", "Why not WebSockets?", "The live path is one-way server to client. Commands still go over POST. SSE fits that and works through ordinary HTTP. WebSockets would be justified for bidirectional low-latency presence, which this app does not require.", "Saying the app uses Socket.io."),
        Q("What is Drizzle?", "ORM.", "A TypeScript query builder and schema definition. schema.ts is the typed model. Migrations are SQL files applied by the Drizzle migrator.", "Code talks to Postgres through Drizzle.", "db.insert(sessionEvents).", "src/db/schema.ts; drizzle/", "Is schema.ts the whole database?", "No. Migrations 0022–0027 create tables that are not in schema.ts and have no product readers yet.", "Assuming every table in SQL is used by the UI."),
        Q("What is a migration?", "Schema change.", "A numbered SQL file in drizzle/ recorded in the journal. npm run db:migrate applies pending files to local Postgres only.", "Schema ships as SQL files, not by hand-editing production.", "0021 adds the trigram index for message search.", "MIGRATIONS.md; drizzle/meta/_journal.json", "Does build migrate?", "No. MIGRATIONS.md says npm run build does not migrate.", "Running drizzle-kit push against Neon."),
        Q("What is RBAC here?", "Authorization model.", "Two layers: org role owner/admin/member, and session role owner/pilot/co_pilot/reviewer/observer/auditor. Capabilities are listed in ROLE_CAPABILITIES.", "Roles decide actions.", "Only owner has members.invite in the session matrix.", "src/lib/permissions.ts", "Is org admin a session role?", "No. A seatless team admin gets a synthetic observer view via source team_admin.", "Treating org admin as session owner."),
        Q("What is a checkpoint?", "Governance.", "A pause. checkpoint_raised records required_role. The session status becomes paused_checkpoint. Only that exact session role may resolve. Observer and Auditor cannot.", "A human must approve before work continues.", "Keyword policies raise after a user message and skip the agent turn.", "src/lib/checkpoints/checkpoints.ts", "Does a parent checkpoint pause a branch?", "No. Pause checks use own-session events only.", "Saying any viewer can approve."),
        Q("What is mock AI?", "Honesty about the demo path.", "If MOCK_AI_RESPONSES is not exactly false, agent replies are canned text prefixed [MOCK RESPONSE]. Live Anthropic is a separate path and is marked mock-verified or live-unverified in project docs.", "The default demo does not call a real model.", "One human post produces a user_message and an agent_message.", "src/lib/mock-ai.ts", "Do embeddings use a real model?", "No. embedText uses a lexical mock even when mock AI is off.", "Claiming production RAG."),
        Q("What is a workspace?", "Tenancy.", "An org. Personal orgs are invite-only sessions. Team orgs add membership, general access, and admin viewing.", "Your current org is the active workspace.", "users.active_org_id.", "src/lib/org/workspace.ts", "What happens when you open a team session from another workspace?", "requireSessionAccess may auto-switch active_org_id. This caused a test flake and is documented in progress notes.", "Ignoring active workspace."),
        Q("What is a guest?", "Limited identity.", "A magic-link user with clerk_id guest:{inviteId}, a signed httpOnly cookie, role observer or reviewer, and no org membership.", "A temporary viewer, not a teammate.", "Redeem sets mp_guest_session.", "src/lib/guest-auth.ts", "Can a guest drive the agent?", "No. requireSessionPermission blocks guests from take_control.", "Treating guests as members."),
        Q("What is the command palette?", "Navigation.", "Cmd/Ctrl+K jump list of sessions and pages. It is not a command runner.", "A keyboard shortcut to jump.", "CommandPalette in AppShell.", "src/components/command-palette.tsx; src/components/app-shell.tsx", "Does it search message text?", "No. Message search is a separate sessions search path.", "Calling it a universal search."),
        Q("How are messages rendered safely?", "XSS.", "MessageText uses react-markdown without rehype-raw and without dangerouslySetInnerHTML. Links allow only http(s) and mailto.", "User text cannot become HTML.", "A javascript: link renders as text.", "src/components/message-text.tsx", "Is every timeline string passed through MessageText?", "No. System lines such as control events are React text nodes. That is safe from HTML injection but is not markdown.", "Claiming dangerouslySetInnerHTML is used."),
        Q("What is Inngest used for?", "Background work.", "Scheduled handoffs, control-request expiry, budget flag evaluation, memory extraction, and task-graph advancement. On-demand handoff works without Inngest.", "Cron-like jobs.", "scheduledHandoffs cron 0 */3 * * *.", "src/inngest/functions.ts", "Is there a queue for user messages?", "No. A user message is handled in the request that posts it, including the agent turn.", "Saying every write is async."),
        Q("What is the budget soft-lock?", "Cost control.", "Monthly spend is the sum of session_events.cost_usd for the org. If spend meets the limit, new sessions, new turn-producing messages, and branches are refused with 402. In-flight sessions are not killed.", "Over budget stops new work.", "assertOrgBudgetAllowsNewWork.", "src/lib/budget.ts", "Does Ask cost count?", "Live Ask checks the soft-lock but does not persist cost, because budget reads session_events and Ask must not write events. This is an open design gap.", "Saying Ask spend is fully metered."),
        Q("What is Tool Mesh?", "Integration governance.", "Each connected tool has a permission: allowed, restricted, or requires_checkpoint. Agent tool calls pass authorizeToolInvocation.", "Tools are not free-for-all.", "Restricted blocks the call.", "src/lib/tool-mesh.ts", "Are live Anthropic tool calls implemented?", "No. Live generateText does not emit agent_tool_call. Tool Mesh on agent turns is the mock [mock_tool:] path.", "Claiming the live model calls Linear."),
        Q("What is a branch?", "History model.", "A new session with parent_session_id and forked_from_event_seq. Timeline reads walk parents and keep events at or before the fork. No events are copied.", "A branch is a fork of history, not a copy of rows.", "createSessionBranch.", "src/lib/sessions/branching.ts; listSessionEvents", "Does merge rewrite the parent timeline?", "No. Merge writes branch_merges only.", "Saying merge concatenates events."),
        Q("What is unread?", "Read state.", "session_read_markers stores last_read_seq per user per session. Unread is derived, not stored on the event.", "Unread is a marker, not a flag on each message.", "POST /api/sessions/:id/read-marker.", "src/lib/sessions/read-marker.ts", "Do team-visible sessions without a seat show unread?", "listSessionsForActor computes unreadCount only for source member.", "Assuming every listed session has an unread badge."),
        Q("What is handoff?", "Knowledge transfer.", "generateHandoffBrief summarizes events since the last brief and appends handoff_brief. Mock mode prefixes [MOCK HANDOFF BRIEF].", "A summary of what happened.", "POST /api/sessions/:id/handoff.", "src/lib/sessions/handoff.ts", "Does Slack get the summary text?", "No. The Slack notice says a brief is ready and includes a link. Title is optional and off by default.", "Saying Slack receives the transcript."),
        Q("What is memory in this app?", "Retrieval.", "memory_facts with status pending, curated, or rejected. Ask and agent context use curated facts. Extraction in mock mode is heuristic. Live extraction returns 501.", "Facts are curated, not auto-trusted.", "PATCH /api/org/memory/:id sets curated or rejected.", "src/lib/memory/memory.ts", "Is there a vector database?", "No. Embeddings are jsonb number arrays. The schema comment says the host lacks vector.", "Claiming pgvector."),
        Q("What tests exist?", "Quality.", "Playwright end-to-end specs against localhost and Clerk test users. There is no unit-test runner in package.json.", "Tests drive the real app.", "e2e/session-access.spec.ts.", "e2e/; playwright.config.ts", "Are tests parallel?", "No. workers: 1, fullyParallel: false.", "Claiming Jest coverage."),
        Q("How do you run it locally?", "Practical ownership.", "Postgres and Redis locally, .env.local, npm run db:migrate, npm run dev. Mock AI on by default.", "Local stack, not a cloud demo.", "README.md.", "README.md", "Can local dev point at Neon?", "src/db/index.ts refuses a non-localhost DATABASE_URL unless NODE_ENV is production or ALLOW_REMOTE_DATABASE is set.", "Pasting a production URL into local env as the normal path."),
        Q("What is not implemented?", "Honesty.", "Phase 4 schema exists for notifications, groups, saved items, pins, and standup, with no product UI. Workflow builder, message edit, huddles, and similar items are out of scope. Live model paths are not fully verified.", "Schema is not a feature.", "No code reads user_notifications.", "drizzle/0022–0027; SLACK_PARITY_PROGRESS.md", "Are connectors live-verified?", "Linear, Notion, and Slack outbound are stub-verified. GitHub OAuth was previously confirmed. Do not claim live Linear calls.", "Presenting fixtures as production traffic."),
    ],
)

add_level(
    "Level 2 — Project implementation",
    [
        Q("Walk through posting a message.", "End-to-end ownership.", "The controller submits the composer. The client POSTs /api/sessions/:id/stream or /events. The route checks access and assertCanSendUserMessage. appendSessionEvent writes user_message. Keyword policies may pause. Otherwise the agent turn runs and appends agent_message. Redis publishes each event. The live client merges by id.", "Send, record, maybe pause, otherwise the agent replies, browsers update.", "Mock reply starts with [MOCK RESPONSE].", "src/app/api/sessions/[id]/events/route.ts; src/lib/sessions/send-block.ts; src/lib/agent-loop.ts", "Who may send?", "The current controller, and the role must allow user_message.write. Completed and paused sessions refuse.", "Saying any member can type."),
        Q("How does appendSessionEvent assign order?", "Concurrency.", "Transaction, SELECT sessions FOR UPDATE, max(sequence_number), then max with forked_from_event_seq, plus one, insert.", "Lock the session, then number the next event.", "See the function body.", "src/lib/sessions/events.ts", "Why lock the session row rather than the events?", "The sequence is a property of the session timeline. Locking the parent row serializes all appends for that session.", "Locking only the last event row."),
        Q("How does the client avoid missing events?", "Realtime correctness.", "History loads first. Then SSE connects. If a live sequence jumps by more than one, the client refetches GET /events?since=lastSeq.", "Catch up if a number is skipped.", "useSessionLiveChannel and loadEvents.", "src/hooks/use-session-live.ts; session-view-client.tsx", "Does the timeline poll?", "No periodic timeline poll. Members poll every 4 seconds. Control polls every 5 seconds while requests are pending.", "Saying the chat polls every second."),
        Q("How does getSessionAccess decide?", "Access implementation.", "Missing session: not found. Guest rules. Explicit non-guest member wins. Personal org without a seat: not found. Team owner/admin without a seat: team_admin observer. Team general access: team role. Else request_access.", "Seat first, then admin view, then team visibility.", "Private session, teammate with no seat: can ask for access.", "src/lib/sessions/session-access.ts", "Why can an admin view a private session?", "Product rule: team owners and admins can view, and the view is logged in admin_session_views, not in the timeline.", "Saying admins are always members."),
        Q("Why do search, Ask, and Activity exclude team_admin?", "Content boundary.", "Those surfaces filter listSessionsForActor to source member or team. A seatless admin can open the session page, and that view is logged, but they do not receive message text through search, Ask, or the activity inbox.", "Seeing that a session exists is not the same as searching its messages.", "Ask returns no message sources for a seatless admin.", "src/lib/ask/ask.ts; src/lib/activity/inbox.ts; e2e/search-seat.spec.ts", "Is that the same as cannot open the session?", "No. Opening the session is allowed and logged.", "Saying admins cannot see private sessions at all."),
        Q("How is a checkpoint resolved?", "Governance flow.", "POST resolve with approve or reject. resolveCheckpoint checks completed status, pending checkpoint, exact required_role, and blocks observer/auditor. It appends checkpoint_resolved. Keyword approve reruns the agent. Tool approve emits agent_tool_call and may run a connector action.", "The named role decides, then the log records the decision.", "Owner sign-off policy.", "src/lib/checkpoints/checkpoints.ts resolveCheckpoint", "What if the role is wrong?", "403 naming the required role.", "Letting the session owner approve a reviewer checkpoint."),
        Q("How does control work?", "Collaboration mechanics.", "controller_user_id is separate from role. Modes open, request, locked. Take uses compare-and-swap except for the owner. Requests expire in 60 seconds. Inngest also expires them every minute.", "One driver at a time.", "session-control.ts takeControl.", "src/lib/sessions/session-control.ts", "Can an observer take control?", "No.", "Equating pilot role with always driving."),
        Q("How are suggestions different from messages?", "Workflow.", "A suggestion is its own event. Accept writes suggestion_accepted, then a user_message linked to the suggestion, then streams an agent turn. Accept does not re-run keyword checkpoint evaluation.", "Suggestions wait for someone who can resolve them.", "A reviewer can suggest; a pilot can accept.", "src/lib/sessions/suggestions.ts", "Who can accept?", "Roles with suggestion.resolve: owner, pilot, co_pilot.", "Saying observers can accept."),
        Q("How does Activity build the inbox?", "Query design.", "getActivityInbox lists sessions the caller can read as member or team, keeps actionable ones that are not completed, then four set queries: unresolved checkpoints, open suggestions, pending access requests, open task nodes assigned to the user. Unread comes from the same list. No per-session loop.", "One list of sessions, then a few queries.", "Checkpoint rows require exact role match.", "src/lib/activity/inbox.ts", "Does a row include message text?", "No.", "N+1 fetching each session's events."),
        Q("How does Ask retrieve?", "Search design.", "Parse 3–300 characters, rate-limit 20 per minute, list readable member/team sessions, ILIKE any query word on message content or handoff summary, plus curated memory facts. Mock mode returns sources only.", "Find passages, cite them, do not invent an answer in demo mode.", "Sources are numbered and link to /sessions/:id#event-:id.", "src/lib/ask/ask.ts", "Are pending facts included?", "No. status must be curated. Personal facts only when scope_id is the caller.", "Searching all memory statuses."),
        Q("How does message search stay fast?", "Indexing.", "Migration 0021 adds pg_trgm and a partial GIN index on payload content for user and agent messages. Search still goes through the shared access list.", "An index helps substring search.", "See the cited file for the concrete path.", "drizzle/0021_message_search_trgm.sql", "Does the index change access?", "No. Access is still decided before the query.", "Putting the access rule only inside the SQL search."),
        Q("How is a guest session opened?", "Alternate auth.", "Owner creates a guest invite. The guest opens the link and POSTs redeem. The server sets an HMAC cookie. Later requests resolve the cookie if Clerk is absent.", "Link, cookie, limited role.", "See the cited file for the concrete path.", "src/app/api/guest/redeem/[token]/route.ts", "What if the invite expired?", "401 with guest_expired on actor resolution, and the live stream ends.", "Treating the token as a permanent password."),
        Q("How does GitHub related context work?", "Integration.", "On create, incident and architecture templates call seedRelatedContextEvent. GitHub search uses the stored token if connected. Linear and Notion are also queried when Allowed. A related_context event is always written.", "New sessions pull related issues and pages.", "See the cited file for the concrete path.", "src/lib/context-spine.ts", "Does a failed GitHub call fail session create?", "The event is still written with an error or not_connected status.", "Saying create rolls back if GitHub is down."),
        Q("How does a Linear issue get created?", "Write path.", "The session panel POSTs a title. requestLinearIssue requires a connection and a permission other than restricted, then always raises a checkpoint. On approve, runConnectorAction calls createLinearIssue and the tool-call event stores the result. Reject creates nothing.", "Ask, wait for approval, then create.", "See the cited file for the concrete path.", "src/lib/connectors/actions.ts", "Can Allowed skip the checkpoint?", "No. Writes pass write: true.", "Treating Allowed as permission to write immediately."),
        Q("How does Slack notify?", "Outbound only.", "raiseCheckpoint and generateHandoffBrief call sendSlackNotification. It requires a connection, permission not restricted, and the matching toggle. Default text has no session title and always has a link.", "A short notice, not a transcript.", "See the cited file for the concrete path.", "src/lib/connectors/slack.ts", "Does the app read Slack?", "No.", "Describing a two-way Slack bot."),
        Q("How are tool secrets stored?", "Secret handling.", "auth_config is an AES-GCM envelope from crypto-secrets. listOrgTools decrypts only to show a label and connected flag. Tokens and webhook URLs are not returned.", "Encrypted at rest, labels in the UI.", "See the cited file for the concrete path.", "src/lib/crypto-secrets.ts; src/lib/tool-mesh.ts", "What if the encryption key is missing in production?", "crypto-secrets requires TOOL_AUTH_ENCRYPTION_KEY in production. Local dev has a deterministic fallback. Do not recite the fallback.", "Printing tokens in API responses."),
        Q("How does onboarding gate pages?", "Request lifecycle.", "proxy.ts redirects a signed-in Clerk user with incomplete onboarding to /onboarding, except API, sign-in, sign-up, onboarding, and post-auth.", "Finish onboarding before the app pages.", "See the cited file for the concrete path.", "src/proxy.ts; src/lib/onboarding-gate.ts", "Are APIs blocked during onboarding?", "The proxy skips /api. Route handlers still require a user. Incomplete onboarding is a page concern more than an API concern.", "Saying proxy authenticates every API."),
        Q("How does the session page authorize?", "Layered checks.", "Layout calls auth.protect. The server page calls requireAppUser and getSessionAccess. The client then calls APIs that check again.", "The page gate is not the only gate.", "See the cited file for the concrete path.", "src/app/sessions/[id]/page.tsx", "Why check again in the API?", "Clients and curl can call APIs directly.", "Trusting the UI to hide buttons."),
        Q("How is audit export different from the timeline?", "Audit.", "Export builds a CSV from events the caller can view. Team admin exports also write admin_session_views. A failed admin export log refuses the file.", "The CSV is a read of the log, not a second log.", "See the cited file for the concrete path.", "src/app/api/sessions/[id]/audit-export/route.ts", "Does export edit events?", "No.", "Calling export a snapshot that can be edited later."),
        Q("How do read markers work?", "Derived state.", "POST read-marker with action read or unread and a sequence number updates session_read_markers. Unread count is events after the marker.", "A bookmark per user.", "See the cited file for the concrete path.", "src/lib/sessions/read-marker.ts", "Is the marker an event?", "No. It is view state.", "Writing unread into session_events."),
        Q("How does branch compare work?", "Read model.", "The compare page loads both sessions the user can access and renders both timelines through MessageText.", "Two histories side by side.", "See the cited file for the concrete path.", "src/app/sessions/compare", "Does compare merge them?", "No.", "Saying compare writes a merge."),
        Q("How does complete work?", "Lifecycle.", "Complete appends session_completed and sets status completed. New user messages, agent messages, and suggestions are refused. Reopen is a later event and status change.", "Close the room for new talk.", "See the cited file for the concrete path.", "complete and reopen routes", "Can you still read a completed session?", "Yes.", "Saying completed deletes the timeline."),
        Q("How does the agent know history?", "Context window.", "historyToMessages keeps user_message and agent_message only, then the model sees that transcript. It is not a vector search of the whole org.", "The agent reads this session's messages.", "See the cited file for the concrete path.", "src/lib/agent-loop.ts", "Does the live agent call tools?", "Not in the current live path.", "Describing a ReAct tool loop that the live code does not run."),
        Q("How is cost recorded?", "Metering.", "Agent turns, handoff, and similar model paths store token_usage and cost_usd on the event via usageWithCost. Budget sums those columns.", "Cost lives on the event that spent it.", "See the cited file for the concrete path.", "src/lib/pricing.ts; src/lib/budget.ts", "Where do mock costs come from?", "Mock paths invent token counts and price them with the same function so the meter is exercisable.", "Saying mock mode records zero cost always — verify before claiming; the mock path does call usageWithCost."),
        Q("How does the members list stay current?", "UI freshness.", "The session view polls GET /members every 4 seconds while the tab is visible. Role changes also refresh on live events.", "People list is polled.", "See the cited file for the concrete path.", "session-view-client.tsx", "Why poll members if SSE exists?", "Not every membership change is guaranteed to be handled as a timeline event the client already understands. The poll is a second path. That is an implementation fact, not a claim that polling is ideal.", "Saying everything is SSE."),
        Q("How does workspace switching work?", "Tenancy UX.", "POST /api/me/active-workspace sets users.active_org_id. Lists are scoped to the active workspace plus collaborator memberships.", "Switching changes which org you are acting in.", "See the cited file for the concrete path.", "src/app/api/me/active-workspace/route.ts", "Can you be in two orgs?", "You can belong to several. One is active.", "Saying each user has one org forever. users.org_id is the deprecated column."),
        Q("How are org invites accepted?", "Onboarding path.", "requireAppUser calls acceptPendingOrgInviteByEmail. Invite links also redeem by token.", "An invite can attach you when you sign in with that email.", "See the cited file for the concrete path.", "src/lib/org/org-invites.ts; src/lib/auth.ts", "Do guests use org invites?", "No. Guests are session-scoped.", "Mixing guest links and team invites."),
        Q("How does the activity badge update?", "UI.", "AppShell polls GET /api/activity?summary=1 every 30 seconds and on focus.", "A count, not the full inbox.", "See the cited file for the concrete path.", "src/components/app-shell.tsx", "Does the badge include private sessions for a seatless admin?", "The inbox function excludes team_admin sources, so those sessions do not contribute message-derived rows. Action rows also require a seat role.", "Saying the badge shows every session in the org."),
        Q("How is the related-context panel rendered?", "UI.", "deriveRelatedContext reads the latest related_context event. Items link only if the URL is http(s). Source pills show GitHub, Linear, and Notion status.", "A panel of links, not raw HTML.", "See the cited file for the concrete path.", "src/app/sessions/[id]/related-context-panel.tsx", "Who can request a Linear issue?", "Roles that may raise a manual checkpoint, on a session that is not completed.", "Letting observers create issues."),
        Q("How does demo connector mode work?", "Testability.", "While mock AI is on, an Owner or Admin can store a demo connection. Linear and Notion then read recorded fixtures instead of the network.", "Demo data, clearly labeled.", "See the cited file for the concrete path.", "src/lib/connectors/core.ts storeDemoConnection", "Can demo mode run in live AI?", "The connection route returns 400 if mock AI is off.", "Calling fixtures live API results."),
        Q("How is rate limiting done for Ask?", "Abuse control.", "Redis INCR on a per-user minute key, with an in-memory fallback if Redis fails. The 21st call returns 429.", "Twenty questions a minute per user.", "See the cited file for the concrete path.", "src/lib/ask/ask.ts assertAskRateLimit", "Is the fallback shared across servers?", "No. In-memory limits are per process. That is a scaling caveat.", "Claiming a global limit when Redis is down."),
        Q("How does the live route detect revocation?", "Security of SSE.", "The stream subscribes first, then checks access. Access generation changes and a 10 second heartbeat re-read access. Guests also have an expiry timer.", "Losing access closes the stream.", "See the cited file for the concrete path.", "src/app/api/sessions/[id]/live/route.ts", "What if Redis drops the access signal?", "The heartbeat recheck is the backup, up to about 10 seconds.", "Saying revocation is instant in every failure mode."),
        Q("How are checkpoint policies created?", "Config.", "POST /api/org/checkpoint-policies with name, trigger, and required_role. Observer and auditor cannot be the resolving role.", "Admins or members, depending on the route's current checks, define when to pause.", "See the cited file for the concrete path.", "src/lib/checkpoints/checkpoints.ts createCheckpointPolicy", "Does the route check org admin?", "The forensic read found POST uses requireAppUser and active workspace without an Owner/Admin check. Say that plainly if asked.", "Assuming every settings write is admin-only."),
        Q("How does memory extraction run?", "Async path.", "Inngest runs hourly and extracts from up to 25 active sessions. Mock extraction writes pending facts. Live extraction throws 501 and the job catches per session.", "Facts start pending until curated.", "See the cited file for the concrete path.", "src/inngest/functions.ts; src/lib/memory/memory.ts", "Does extraction change the timeline?", "It writes memory_facts, not session message edits.", "Saying memory rewrites messages."),
        Q("How does the manager agent work?", "Delegation.", "POST delegate decomposes a goal into a task graph. Mock mode uses a canned plan. Live decompose returns 501. Completing a node can advance the graph through Inngest.", "Split a goal into nodes.", "See the cited file for the concrete path.", "src/lib/manager-agent.ts", "Is live decomposition implemented?", "No. 501 when mock is off.", "Demoing live multi-agent planning as shipped."),
        Q("How does playbook extraction work?", "Reuse.", "extract-playbook can use an LLM when a key and live mode allow, otherwise a mechanical extract. Patterns can spin up a new session.", "Turn a session into a reusable pattern.", "See the cited file for the concrete path.", "src/lib/playbooks.ts; src/lib/patterns.ts", "Is playbook LLM quality verified?", "Treat live extract as unverified unless project docs say otherwise.", "Claiming evaluated prompt quality."),
        Q("How does the composer decide it is blocked?", "Client rules.", "resolveComposerState considers replay, streaming, pause, control, budget, and completed status. The server enforces the same ideas again.", "The UI explains the block; the API is the real gate.", "See the cited file for the concrete path.", "src/lib/composer-state.ts; send-block.ts", "Can a blocked composer be bypassed?", "A direct POST still hits the server checks.", "Relying on disabled buttons."),
        Q("How does deep link to an event work?", "Navigation.", "Timeline items have id event-{id}. Activity and Ask links use /sessions/:id#event-:id. The session view scrolls once when events load.", "A link lands on the message.", "See the cited file for the concrete path.", "session-view-client.tsx", "What if the event is not loaded?", "The anchor is marked handled so the page does not keep jumping.", "Assuming infinite history is always in the DOM."),
        Q("How does the app refuse a non-local database in development?", "Safety.", "src/db/index.ts throws if DATABASE_URL host is not localhost unless production or ALLOW_REMOTE_DATABASE=1. Migrate scripts have their own local and Neon guards.", "Dev cannot silently write to production.", "See the cited file for the concrete path.", "src/db/index.ts; scripts/db-target.mjs", "Does the guard print the connection string?", "It prints the hostname, not the URL.", "Logging secrets while explaining the guard."),
        Q("What does listSessionEvents do for a branch?", "Read algorithm.", "Recursively load the parent timeline, keep events with sequence at or before the fork, then append this session's own events, dedupe by id, sort by sequence.", "Read parents, do not copy them.", "See the cited file for the concrete path.", "src/lib/sessions/events.ts", "Complexity?", "O(depth * events) reads if each ancestor is queried separately. For deep branch chains this is a real cost.", "Saying branch reads are O(1)."),
    ],
)

# Remaining levels are generated with the same honesty bar, shorter but still specific.
def bulk(level_name, rows):
    items = []
    for row in rows:
        items.append(Q(*row))
    add_level(level_name, items)


bulk(
    "Level 3 — Technology and design decisions",
    [
        ("Why Next.js rather than a separate React SPA and API?", "Stack defense.", "One deployable App Router app serves pages and route handlers. The likely rationale is a small team and one TypeScript codebase. A SPA plus API would separate scaling but add a second deploy and CORS.", "One app, one language.", "src/app/api and src/app pages.", "package.json", "When would you split?", "If API CPU from agent turns starved page rendering, a worker service would be the first split, not a rewrite.", "Saying Next.js was chosen after a formal bake-off that the repo does not record."),
        ("Why TypeScript?", "Language.", "The repo is TypeScript throughout src. Types catch role strings, event payloads, and route params at compile time. The interview rationale is maintainability of a permission-heavy app.", "Types document the contracts.", "SessionRole, ToolPermission.", "tsconfig.json", "Does TypeScript stop runtime abuse?", "No. Routes still validate bodies.", "Saying types replace validation."),
        ("Why PostgreSQL rather than MongoDB?", "Data model.", "Access depends on joins and uniqueness: memberships, sequences, invites. Transactions lock a session row while appending.", "Relations and transactions matter here.", "session_members primary key (session_id, user_id).", "src/db/schema.ts", "Could Mongo work?", "Yes, with careful unique indexes and transactions. The current code is written for SQL.", "Calling documents impossible."),
        ("Why Drizzle rather than Prisma?", "ORM.", "Drizzle is what the repo uses. It stays close to SQL, which matters for FOR UPDATE and hand-written migrations. Prisma is a reasonable alternative with a heavier client.", "SQL-shaped queries.", "appendSessionEvent uses drizzle transaction and for('update').", "src/lib/sessions/events.ts", "Would you switch?", "Only with a migration plan. Do not claim Drizzle was benchmarked against Prisma in this repo.", "Inventing benchmark numbers."),
        ("Why Redis pub/sub rather than polling the timeline?", "Realtime choice.", "Polling every client would multiply event reads. Redis notifies subscribers. Postgres remains authoritative.", "Push changes, read truth from SQL.", "publishSessionEvent.", "src/lib/realtime.ts", "Why not Redis as the store?", "Pub/sub is not durable history. A reconnect must read Postgres.", "Using Redis lists as the audit log."),
        ("Why SSE rather than WebSockets?", "Transport.", "Updates are server to client. User actions are POSTs. SSE is enough and reuses HTTP auth via fetch.", "One-way push.", "live route.", "src/app/api/sessions/[id]/live/route.ts", "What would force WebSockets?", "Collaborative cursors or client-to-server presence at high frequency.", "Saying SSE cannot carry JSON."),
        ("Why Clerk rather than custom passwords?", "Auth.", "The app does not hash passwords. Clerk owns sign-in. The app owns authorization. That reduces credential risk and adds a vendor dependency.", "Do not build password storage.", "users.clerk_id.", "src/lib/auth.ts", "What is the downside?", "Outage or misconfiguration of Clerk blocks sign-in. Guest links are a separate path for that reason.", "Saying the app stores bcrypt hashes."),
        ("Why session cookies rather than JWTs in localStorage?", "Session model.", "Clerk manages the browser session. Guest access uses an httpOnly HMAC cookie. The app does not put bearer tokens in localStorage.", "Tokens the page script cannot read are harder to steal via XSS.", "mp_guest_session httpOnly.", "src/lib/guest-auth.ts", "Is CSRF considered?", "SameSite=lax on the guest cookie reduces cross-site POSTs. A full CSRF review of every cookie path is not documented as a separate module.", "Claiming a custom CSRF token library that does not exist."),
        ("Why an append-only event log?", "Design.", "The timeline is the audit record. Corrections are new events, not edits. Branching can point at a sequence without copying.", "History stays explainable.", "No update of session_events in src.", "src/lib/sessions/events.ts", "What is the cost?", "The table grows forever. Retention and partitioning are future work, not current features.", "Saying append-only means the database enforces it. There is no trigger."),
        ("Why jsonb payloads?", "Schema flexibility.", "Event types differ. A payload column avoids a table per event type. The cost is weaker column constraints.", "Flexible events, stricter tables around them.", "payload jsonb not null.", "src/db/schema.ts sessionEvents", "How do you query inside jsonb?", "Search uses payload->>'content'. The trigram index supports that expression.", "Saying jsonb cannot be indexed."),
        ("Why mock AI by default?", "Engineering practice.", "The product can be developed and tested without a model key. The cost is that live behavior is a separate verification.", "Demo without pretending the model ran.", "isMockAiEnabled.", "src/lib/mock-ai.ts", "How should you say this in an interview?", "Say mock mode is the default and live Anthropic is wired but not fully verified.", "Saying the demo answers are model output."),
        ("Why Inngest rather than node-cron in process?", "Jobs.", "Inngest runs scheduled functions through /api/inngest and can retry. Local README says Inngest is optional for on-demand handoff.", "Schedules should survive a single request.", "The cited files show the current implementation.", "src/inngest/functions.ts", "Is Inngest required to use the app?", "No for on-demand handoff.", "Saying the web server itself sleeps until cron."),
        ("Why postgres.js with prepare false?", "Driver.", "src/db/index.ts creates postgres(connectionString, { prepare: false }). That avoids prepared-statement issues with some poolers. Neon poolers are a likely reason; the file does not comment further.", "A driver setting, not a product feature.", "The cited files show the current implementation.", "src/db/index.ts", "What is the trade-off?", "No server-side prepared statements.", "Inventing a measured latency win."),
        ("Why shadcn and Base UI?", "UI kit.", "components.json and src/components/ui show a local component set. The choice keeps markup in the repo rather than a sealed library.", "Own the components.", "The cited files show the current implementation.", "src/components/ui", "Is the design system fully accessible?", "Several labels exist; gaps remain, including no skip link.", "Claiming WCAG certification."),
        ("Why Tailwind?", "Styling.", "Tailwind 4 and PostCSS are in the manifest. Utility classes plus CSS variables define the cream and orange theme.", "Fast UI iteration.", "src/app/globals.css if present; components.", "package.json", "Downside?", "Long class strings and weaker semantic CSS.", "Saying Tailwind replaces component structure."),
        ("Why Playwright rather than unit tests only?", "Testing.", "The risky bugs are access bugs across users. Specs sign in real Clerk test users and call APIs.", "Permissions need end-to-end proof.", "The cited files show the current implementation.", "e2e/search-seat.spec.ts", "What is missing?", "No unit tests for pure functions such as answerIsFullyCited.", "Claiming high unit coverage."),
        ("Why not GraphQL?", "API style.", "The client needs specific session operations, not arbitrary graphs. REST route handlers match that.", "Fixed operations, simple auth.", "route.ts files.", "src/app/api", "When would GraphQL help?", "Many clients with different field needs. That is not the current product.", "Saying REST cannot evolve."),
        ("Why modular monolith rather than microservices?", "Architecture.", "One codebase owns auth, events, and permissions. Splitting early would distribute the access rule, which this project treats as dangerous.", "One access function is easier to audit.", "getSessionAccess.", "src/lib/sessions/session-access.ts", "First service to extract?", "Model calls and connector HTTP, because they are slow and external.", "Proposing microservices as a default upgrade."),
        ("Why encrypt connector secrets in the app?", "Secrets.", "OAuth tokens cannot sit in plaintext jsonb. AES-GCM envelope is in crypto-secrets.", "Database leak should not equal token leak.", "encryptJson.", "src/lib/crypto-secrets.ts", "Where is the key?", "TOOL_AUTH_ENCRYPTION_KEY. Never paste it.", "Storing the key in the same table as the ciphertext."),
        ("Why curate memory before Ask uses it?", "Trust.", "Pending and rejected facts are excluded so unreviewed extraction cannot become an answer source.", "A human accepts a fact first.", "ask.ts status = curated.", "src/lib/ask/ask.ts", "Who curates?", "PATCH memory is currently a signed-in workspace call without an Owner/Admin check in the forensic review. Say the route as it is.", "Saying only admins can curate without checking the route."),
        ("Why ILIKE for Ask rather than embeddings?", "Retrieval choice.", "Mock embeddings are lexical anyway, and the live embedding provider is not wired. Ask matches words with ILIKE.", "Honest retrieval for the current stack.", "src/lib/ask/ask.ts retrieve.", "src/lib/embeddings.ts", "What would you change with real embeddings?", "Hybrid search: keyword plus vector, still filtered by the same session access list.", "Claiming semantic Ask today."),
        ("Why does GitHub use its own fetch path?", "Consistency.", "GitHub search predates the shared connectorRequest helper. Linear, Notion, and Slack use the helper that records rate limits.", "Older path, newer path.", "The cited files show the current implementation.", "src/lib/context-spine.ts; src/lib/connectors/core.ts", "Should GitHub move?", "Yes as a cleanup, so rate limits are recorded the same way. It is not done.", "Saying all connectors share one HTTP function today."),
        ("Why is sequence uniqueness composite?", "Integrity.", "Unique (session_id, sequence_number) allows the same number in different sessions and forbids duplicates in one session.", "Order is per session.", "schema unique.", "src/db/schema.ts", "Is the unique index enough without the lock?", "It prevents duplicates but concurrent writers would error instead of queueing. The lock makes the happy path orderly.", "Dropping the lock because the unique index exists."),
        ("Why synthetic observer for team admins?", "Least privilege.", "Admins can view without receiving a write role. Join lets them take a real seat if they need to participate.", "View is not the same as drive.", "getSessionAccess team_admin branch.", "src/lib/sessions/session-access.ts", "Can they manage sharing?", "canManageShare allows team admins even without members.invite.", "Saying the synthetic observer can do nothing."),
        ("Why log admin views outside the timeline?", "Audit separation.", "Admin viewing is an access record, not a session message. admin_session_views stores one view per admin per session per day.", "Watching is logged without polluting the chat.", "The cited files show the current implementation.", "src/lib/sessions/admin-access-log.ts", "Why fail open on view log?", "The code retries once, then still serves the session. Export fails closed. That asymmetry is worth defending or fixing.", "Saying both fail closed."),
        ("Why local-only migrate by default?", "Operational safety.", "A wrong URL should not change production. Neon has a separate command and host check.", "Two databases, two commands.", "The cited files show the current implementation.", "MIGRATIONS.md", "Does the app auto-migrate on boot?", "No.", "Running migrate as part of next build."),
        ("Why Vercel as the documented host?", "Deployment.", "README and MIGRATIONS name Vercel and Neon. .vercel exists. This study did not verify a live deployment.", "Documented target, not a verified runtime.", "The cited files show the current implementation.", "README.md", "What is missing for production?", "CI, monitoring, and the README security TODOs, including disabling dev auth.", "Claiming the app is production-hardened."),
        ("Why react-markdown?", "Rendering.", "It turns a subset of markdown into React elements without HTML injection.", "Formatting without HTML.", "MessageText.", "src/components/message-text.tsx", "Why not allow images?", "Images widen the abuse surface and are not required for the timeline.", "Enabling rehype-raw for convenience."),
        ("Why a single MessageText component?", "Consistency.", "One renderer means one XSS policy. New surfaces such as Ask reuse it.", "One door for untrusted text.", "Ask excerpts use MessageText.", "src/app/ask/ask-client.tsx", "What still bypasses markdown?", "Search snippets and system lines render as text.", "Saying every string in the app goes through MessageText."),
        ("Why per-org tool rows?", "Tenancy.", "connected_tools is unique on org and tool name. Tokens belong to a workspace, not a user.", "The team connects Linear once.", "schema connectedTools.", "src/db/schema.ts", "Can two orgs share a token?", "Not through this table.", "Storing tokens on the user row."),
        ("Why checkpoint writes even when Allowed?", "Safety.", "A write changes an external system. The code forces a checkpoint for connector writes.", "Reading is not writing.", "authorizeToolInvocation write flag.", "src/lib/tool-mesh.ts", "Does Allowed still matter?", "Yes. Restricted blocks the write before a checkpoint.", "Saying Allowed means no human review for creates."),
        ("Why fixtures for Linear and Notion?", "Testing without credentials.", "Demo connections replay recorded JSON. Specs do not need live OAuth.", "Deterministic tests.", "The cited files show the current implementation.", "src/lib/connectors/fixtures", "Are fixtures a production fallback?", "Only when the connection is marked demo, and demo connect is refused when mock AI is off.", "Serving fixtures to a live OAuth connection."),
        ("Why rate-limit state on the tool row?", "Operability.", "rate_limited_until is shared by every server using that database. An in-memory limit would not be.", "One workspace, one backoff.", "connectorRequest.", "src/lib/connectors/core.ts", "What about Ask's fallback?", "Ask falls back to process memory if Redis fails. Different mechanism.", "Saying every rate limit is in Postgres."),
        ("Why not pgvector today?", "Constraint.", "The schema stores embeddings as jsonb and comments that the host lacks vector.", "The environment did not support the extension.", "memory_facts.embedding.", "src/db/schema.ts", "Would you add it later?", "On a host with pgvector, yes, after real embeddings exist.", "Saying jsonb vectors are equivalent to an ANN index."),
        ("Why UTC month for budget?", "Accounting.", "startOfUtcMonth avoids local timezone month boundaries.", "One month definition.", "The cited files show the current implementation.", "src/lib/budget.ts", "Is spend cached?", "getOrgMonthlySpend sums events. Hourly Inngest updates flags, but enforcement recomputes spend.", "Saying the soft_locked flag alone is the enforcement."),
        ("Why compare-and-swap on take control?", "Concurrency.", "takeControl can require the expected controller so two takers do not both win, except the owner path.", "The loser retries or sees the new driver.", "The cited files show the current implementation.", "session-control.ts", "What isolation level?", "The code uses transactions and locks in control paths. Do not invent a custom isolation level beyond what the file shows.", "Saying last write always wins without reading the function."),
        ("Why hand-written SQL after migration 0010?", "Process.", "Snapshots stop at 0010. Later files are hand-written and often idempotent.", "Generated then manual.", "The cited files show the current implementation.", "drizzle/meta", "Risk?", "schema.ts can drift from SQL. 0022–0027 are the current drift.", "Assuming generate always matches production."),
        ("Why Playwright workers = 1?", "Test reliability.", "Specs share Clerk and a local database. Serial runs reduce cross-talk.", "Stability over speed.", "The cited files show the current implementation.", "playwright.config.ts", "Downside?", "Slow suites.", "Running them in parallel without isolation."),
        ("Why does the proxy not protect APIs?", "Architecture.", "The comment says API auth stays on the handlers. Each route must call requireAppUser or requireActor.", "Handlers own API auth.", "The cited files show the current implementation.", "src/proxy.ts", "Risk?", "A new route that forgets the check is public. Review new routes for that.", "Assuming middleware already blocked anonymous API calls."),
        ("Why active_org_id instead of Clerk orgs?", "Product model.", "Personal and team workspaces, invites, and session access are app rules Clerk orgs do not encode.", "The product's tenancy is custom.", "The cited files show the current implementation.", "src/lib/org/workspace.ts", "Cost?", "The app must keep membership consistent itself.", "Saying Clerk orgs are the source of truth."),
    ],
)

# Levels 4-10: keep required counts with distinct questions.
def rows_from(pairs):
    out = []
    for q, a, refs in pairs:
        out.append((
            q,
            "Whether you can answer from this repository rather than from a generic design.",
            a,
            "State the behavior, then name the file that implements it.",
            a,
            refs,
            "Where would a change to this behavior have to be made, and what must stay true?",
            "Change the cited module, keep the access check, and do not rewrite session_events if the feature is part of the timeline.",
            "Claiming a stronger guarantee than the cited code enforces.",
        ))
    return out


bulk("Level 4 — Advanced engineering", rows_from([
    ("How does SELECT FOR UPDATE prevent duplicate sequence numbers?", "The transaction locks the session row. Other appends wait. After commit, the next writer sees the new max.", "src/lib/sessions/events.ts"),
    ("What happens if Redis publish throws after commit?", "The event stays in Postgres. publishSessionEvent logs the failure. Clients catch up by reading events.", "src/lib/realtime.ts; events.ts"),
    ("Why subscribe to Redis before sending SSE ready?", "A publish between ready and subscribe would be lost. The live route subscribes first.", "src/app/api/sessions/[id]/live/route.ts"),
    ("How does branch sequence numbering work?", "The first own sequence is max(local max, fork sequence) + 1. Parent rows are not copied.", "appendSessionEvent"),
    ("How does listSessionEvents handle nested branches?", "It recurses to the parent, filters at each fork, and merges.", "listSessionEvents"),
    ("What is the access generation key for?", "signalSessionAccess increments session-access-gen and publishes access_changed so streams re-check access.", "src/lib/realtime.ts"),
    ("How does budget enforcement avoid stale flags?", "assertOrgBudgetAllowsNewWork recomputes spend instead of trusting soft_locked alone.", "src/lib/budget.ts"),
    ("Why can completed sessions still accept some events?", "The completed guard blocks only user_message, agent_message, and suggestion. Other event types can still append.", "appendSessionEvent"),
    ("How are inherited checkpoints prevented from pausing a branch?", "Pause logic reads own events only.", "src/lib/checkpoints/checkpoints.ts"),
    ("What is the SSE queue cap for?", "The live route caps queued messages at 500 so a slow client cannot grow memory without bound.", "live/route.ts"),
    ("How does guest expiry interact with SSE?", "A timer at expiresAt ends the stream with guest_expired.", "live/route.ts; guest-auth.ts"),
    ("Why is prepare false relevant to pooling?", "Transaction poolers can break named prepared statements. The driver disables them.", "src/db/index.ts"),
    ("How does the trigram index differ from btree?", "GIN trigram supports substring ILIKE. Btree does not.", "drizzle/0021_message_search_trgm.sql"),
    ("What isolation issue remains without a DB trigger on session_events?", "A script or SQL console can still update rows. Append-only is an application rule.", "drizzle SQL; src search"),
    ("How does connectorRequest treat 401?", "It sets revoked_at and raises a revoked error so the UI can ask for reconnect.", "src/lib/connectors/core.ts"),
    ("Why does Slack treat 403 differently?", "Slack webhook failures are not always token revocation. The helper skips the revoked mark for Slack 403.", "connectorRequest"),
    ("How does Ask citation validation work?", "Every sentence must end with a citation that refers to a retrieved source. Otherwise the answer is dropped.", "src/lib/ask/ask.ts answerIsFullyCited"),
    ("Why is Ask rate limit keyed by minute bucket?", "The Redis key includes the user and the minute so the counter expires naturally.", "assertAskRateLimit"),
    ("How does control request expiry decide auto-grant?", "If the request expired and the controller is idle by last-active and last-seen thresholds, control auto-grants. Otherwise the request expires.", "session-control.ts"),
    ("What does CAS mean in takeControl?", "The update succeeds only if the controller is still the expected user, so a concurrent take loses.", "takeControl"),
    ("How does the client parse SSE without EventSource?", "fetch returns a stream. The hook splits frames on blank lines and reads event and data fields.", "src/hooks/use-session-live.ts"),
    ("Why can publish failure not roll back?", "Redis is outside the Postgres transaction. Dual-write consistency is 'database first'.", "appendSessionEvent"),
    ("How does related context avoid failing session create?", "Search errors become status fields on the related_context event.", "seedRelatedContextEvent"),
    ("What is the import cycle risk around connectors and checkpoints?", "Checkpoints dynamically import connector actions and Slack so tool-mesh can import checkpoints without a cycle.", "src/lib/checkpoints/checkpoints.ts"),
    ("How does demo auth differ from OAuth auth?", "Demo auth stores demo: true and no provider token. Live calls are skipped.", "storeDemoConnection"),
    ("Why is last_error capped at 1000 characters?", "Migration 0028 checks length so a provider body cannot bloat the row.", "drizzle/0028"),
    ("How does the app avoid leaking webhook URLs?", "listOrgTools returns labels, not auth_config.", "src/lib/tool-mesh.ts"),
    ("What happens to in-memory Ask limits on serverless?", "Each instance has its own map. Redis is the shared limiter when available.", "ask.ts"),
    ("How does historyToMessages reduce prompt size risk?", "It includes only user and agent messages, not every system event. It does not by itself cap token count; say that limit is not a separate documented truncator unless you find one.", "agent-loop.ts"),
    ("Why is RLS not the authorization system?", "RLS is enabled with no policies. The app connects as one database user and enforces access in TypeScript.", "drizzle/0000; session-access.ts"),
]))

bulk("Level 5 — Debugging and problem solving", rows_from([
    ("A user says the timeline stopped updating. Where do you look?", "Check the live connection pill, Redis, GET /events?since, and whether publishSessionEvent logged a failure.", "use-session-live.ts; realtime.ts"),
    ("Two users both think they sent sequence 10. What do you inspect?", "The unique constraint and whether both transactions locked the session row.", "events.ts; schema unique"),
    ("Search returns a private session message to the wrong user. What is the first question?", "Did the query use listSessionsForActor or getSessionAccess, or did it search all events?", "event-search.ts; session-access.ts"),
    ("Ask returns a pending memory fact. What broke?", "The status filter curated was skipped.", "ask.ts"),
    ("A seatless admin sees message text in Ask. What rule failed?", "The member/team source filter.", "ask.ts; e2e/ask.spec.ts"),
    ("The agent replies while a checkpoint is pending. What gate failed?", "assertSessionNotPausedForWrites or the keyword raise path.", "checkpoints.ts; agent-loop.ts"),
    ("A completed session accepts a new message. Where?", "appendSessionEvent completed guard and send-block.", "events.ts; send-block.ts"),
    ("Guest cookie works after the invite was deleted. What check is missing?", "resolveGuestUser treats a missing invite as expired or none. Trace that function.", "guest-auth.ts"),
    ("Slack test returns 403 while connected. Why might that be correct?", "Permission is still restricted.", "slack.ts; tool permission"),
    ("Linear create happens before approval. What flag was missed?", "requestLinearIssue must raise a checkpoint and must not call createLinearIssue directly.", "actions.ts"),
    ("Budget does not block a new session. What do you measure?", "Sum of cost_usd this UTC month versus monthly_limit_usd, and whether assertOrgBudgetAllowsNewWork ran.", "budget.ts"),
    ("Local app refuses to start with a database error. What guard fired?", "DATABASE_URL host is not localhost.", "src/db/index.ts"),
    ("Migration says pending but columns exist. What does the runbook say?", "Do not migrate. Check db:status and hashes.", "MIGRATIONS.md"),
    ("OAuth callback says state mismatch. What is checked?", "Signed state org id must equal the active workspace.", "github-oauth.ts; connectors/oauth.ts"),
    ("Messages render raw HTML. What changed?", "Someone enabled rehype-raw or bypassed MessageText.", "message-text.tsx"),
    ("Unread count is wrong after marking read. What row do you inspect?", "session_read_markers for that user and session.", "read-marker.ts"),
    ("Branch timeline is missing parent messages. What read path is wrong?", "listOwnSessionEvents was used instead of listSessionEvents.", "events.ts"),
    ("Control stuck on a user who left. What cleanup exists?", "Org removal revokes control and grants it to the session owner.", "org-admin.ts removeOrgMember"),
    ("Activity inbox is slow. What would you measure?", "Whether it still uses four set queries or has become per-session.", "activity/inbox.ts"),
    ("SSE reconnects in a loop. What backoff exists?", "500 ms doubling to 10 s.", "use-session-live.ts"),
    ("A 402 appears on send. What does it mean here?", "Org budget soft-lock refused new work.", "budget.ts"),
    ("Mock tool call is allowed even though the tool is restricted. What function decides?", "authorizeToolInvocation.", "tool-mesh.ts"),
    ("Demo Linear data appears in production-like mode. What should have blocked it?", "Demo connection is refused when mock AI is off.", "connection route"),
    ("Handoff Slack notice includes the transcript. Is that the current code?", "No. The notice is a short sentence plus a link.", "slack.ts buildSlackText"),
    ("Onboarding redirects forever. Which paths must stay reachable?", "onboarding, post-auth, api, sign-in, sign-up.", "proxy.ts; onboarding-gate.ts"),
    ("Admin view is not logged. What conditions are required?", "source team_admin, team org, and the session GET path.", "admin-access-log.ts"),
    ("Export returns 503. What failed?", "The admin export log write.", "audit-export route"),
    ("Playwright cannot start. What does the config load first?", "guard-local-db and .env.local.", "playwright.config.ts"),
    ("A member changed tool permission. Is that currently blocked?", "Permission PATCH does not call requireWorkspaceAdmin. Report the actual check.", "src/app/api/org/tools/[id]/route.ts"),
    ("Typecheck fails after a schema edit. What else must change?", "schema.ts and a new SQL migration plus journal entry.", "MIGRATIONS.md"),
]))

bulk("Level 6 — System design and scalability", rows_from([
    ("How does this app behave with 100 concurrent users?", "A single Next server, one Postgres, and Redis pub/sub is a plausible fit. This is an estimate, not a measured benchmark.", "architecture"),
    ("What breaks first at 10,000 concurrent live sessions?", "Open SSE connections and per-session Redis subscriptions, then Postgres reads for history. Measure connection count and event query latency.", "live route"),
    ("How would you scale reads of long timelines?", "Paginate by sequence, cache immutable event pages, and keep the append lock only on write.", "events.ts"),
    ("How would you scale writes?", "The per-session row lock is fine because contention is per session, not global. Hot sessions need shorter transactions.", "appendSessionEvent"),
    ("Should session_events be partitioned?", "At large volume, partition by time or hash session_id. Not implemented.", "schema"),
    ("How would you add read replicas?", "History reads can go to a replica. Access checks and appends stay on the primary.", "proposed"),
    ("What if Redis is unavailable?", "Fall back to client refetch. Do not block writes if the product prefers durability over live push.", "realtime.ts"),
    ("What if Anthropic is slow?", "The request holds until the model returns or the stream ends. A queue would isolate web latency. Not implemented for turns.", "agent-loop.ts"),
    ("How would you meter Ask cost?", "A usage table, because session_events must stay free of Ask writes. This needs a schema decision.", "ask.ts; budget.ts"),
    ("How would you run multiple web instances?", "They share Postgres and Redis. In-memory rate-limit fallbacks must not be the only limiter.", "ask.ts"),
    ("Where does horizontal scaling fail today?", "Local in-memory fallbacks, SSE connection limits, and lack of a worker tier for model calls.", "proposed"),
    ("How would you protect Postgres from search load?", "The trigram index helps. Also cap result counts and keep the access filter selective.", "0021"),
    ("What is the fan-out pattern?", "One publish per event, many SSE subscribers on that session channel.", "realtime.ts"),
    ("How would you back up the audit log?", "Postgres backups. The log is the events table. Test restore.", "proposed"),
    ("How would you handle a region outage?", "Not designed today. Neon and Vercel multi-region would be a later design, not a current feature.", "proposed"),
    ("What queue would you add first?", "Agent turns and connector calls, with the checkpoint still decided before the write.", "proposed"),
    ("How do you keep authorization correct after a split?", "One library for getSessionAccess, imported by every service. No second SQL copy of the rule.", "session-access.ts"),
    ("What cache is safe?", "Session metadata with short TTL. Do not cache authorization decisions across membership changes without invalidation.", "proposed"),
    ("How would you load-test this?", "k6 or Playwright against local, with SSE clients and message sends. No benchmark is recorded in the repo.", "proposed"),
    ("What happens if one org has millions of events?", "Monthly budget sums and timeline reads need indexes and pagination. Some list paths still load full histories.", "budget.ts; events.ts"),
    ("How should file storage work if added?", "Object storage for attachments. The current app does not store uploaded files as a product feature.", "proposed"),
    ("How would you rate-limit all APIs?", "Today limits are specific: Ask, control requests, connector backoff. A general limiter is not present.", "ask.ts; session-control.ts"),
    ("What is the multi-tenant isolation model?", "Org id on sessions and tools, plus session membership. There is no separate database per tenant.", "schema"),
    ("How would you do zero-downtime migrations?", "Additive SQL, deploy code that tolerates both shapes, then backfill. Current rule is additive migrations.", "MIGRATIONS.md"),
    ("What observability is missing?", "No metrics, tracing, or error tracker is wired in package.json. Logs are console and platform logs.", "package.json"),
    ("How would you shed load?", "Refuse new agent turns first, keep reads. Budget already refuses new work when over limit.", "budget.ts"),
    ("Can CDN help?", "Static assets yes. Authenticated session APIs no.", "proposed"),
    ("How would you design notification fan-out later?", "The unused user_notifications table is the schema start. Writers must still check session seats before storing pointers.", "drizzle/0022"),
    ("What consistency does the timeline provide?", "Per session, committed events are totally ordered. Cross-session ordering is by timestamp only.", "events.ts"),
    ("How would you redesign for 100x traffic without microservices first?", "Move model calls to workers, pool SSE, paginate timelines, and add metrics. Split services only after that.", "proposed"),
]))

bulk("Level 7 — Project cross-questioning", rows_from([
    ("You said the log is append-only. Show me the code that enforces it.", "Application inserts only, in appendSessionEvent. There is no database trigger. Scripts used for tests can delete.", "events.ts"),
    ("You said admins cannot read private messages. They can open the session. Explain.", "Opening is allowed and logged. Search, Ask, and Activity do not return that message text to a seatless admin.", "session-access.ts; ask.ts"),
    ("You said every API is authenticated. What about the proxy?", "The proxy does not call auth.protect. Each handler must.", "proxy.ts"),
    ("You said tools are admin-only. Can a member disconnect GitHub?", "DELETE /api/org/tools/:id checks the user and workspace, not Owner/Admin.", "tools/[id]/route.ts"),
    ("You said the model uses tools. Where is the live tool loop?", "It is not in the live Anthropic path. Mock messages can include [mock_tool:].", "mock-ai.ts; agent-loop.ts"),
    ("You said memory is semantic. What does embedText do when mock AI is off?", "It still calls the lexical mock and warns.", "embeddings.ts"),
    ("You said Ask answers are cited. What does demo mode return?", "answer null and the note that summaries need a live model.", "ask.ts"),
    ("You said cost is tracked. Where does Ask cost go?", "It is returned to the caller and not stored.", "ask.ts"),
    ("You said guests are safe. Can a guest call Ask?", "Ask requires a Clerk user and returns 403 for guests.", "api/ask/route.ts"),
    ("You said merge combines branches. What table changes?", "branch_merges only. Parent events are unchanged.", "branching.ts"),
    ("You said Redis is required for correctness. Is it?", "Correctness of history is Postgres. Redis is for live delivery.", "realtime.ts"),
    ("You said RLS protects rows. Where are the policies?", "There are none in the migrations.", "drizzle/0000"),
    ("You said onboarding blocks the product. Can an incomplete user call an API?", "The proxy skips /api.", "proxy.ts"),
    ("You said dev auth is local only. What stops it in production?", "README says turn it off. auth.ts checks only the env string true, not NODE_ENV.", "auth.ts; README.md"),
    ("You said notifications exist. Show the inbox writer.", "The tables exist. No product writer was found.", "drizzle/0022"),
    ("You said pins exist. Where is the pin button?", "session_pins is schema only.", "drizzle/0026"),
    ("You said Slack is connected with OAuth. How does this app connect Slack?", "An incoming webhook URL, not Slack OAuth.", "slack.ts"),
    ("You said Notion can create pages. What does the connector allow?", "Read-only search.", "notion.ts; types.ts"),
    ("You said Linear writes are allowed when the tool is Allowed. What happens on request?", "A checkpoint is raised and the session pauses.", "actions.ts"),
    ("You said the live agent is verified. What does the verification doc say?", "Several model steps are mock-verified only. Do not upgrade that claim.", "VERIFICATION_STATUS.md"),
    ("You said there is CI. Where is the workflow?", "No .github workflows.", "repository root"),
    ("You said Docker is the deploy unit. Where is the Dockerfile?", "There is none.", "repository root"),
    ("You said search snippets are sanitized markdown. How are they rendered?", "As React text in the sessions list, not through MessageText.", "sessions-client.tsx"),
    ("You said one access function. Does listAccessibleSessions duplicate the rule?", "Yes, as SQL CASE in the same module. It is a second expression of the same order, and it has a documented divergence for external internal-only members.", "session-access.ts"),
    ("You said team_access_role is normalized everywhere. Is it?", "getSessionAccess normalizes it. The list SQL returns the raw column.", "session-access.ts"),
    ("You said failed admin view logging blocks the page. What does the code do?", "It retries once and still serves the session.", "admin-access-log.ts"),
    ("You said Inngest memory extraction works live. What happens?", "Live extraction throws 501 and the job skips that session.", "memory.ts; inngest functions"),
    ("You said the encryption key is always required. What about local dev?", "Production requires the key. Local dev can derive a fallback. Do not describe the fallback secret.", "crypto-secrets.ts"),
    ("You said all connector HTTP is centralized. What about GitHub search?", "GitHub search still uses fetch directly.", "context-spine.ts"),
    ("You said members cannot change budgets. What does PUT budget check?", "The forensic read found requireAppUser and workspace, not an org-role check. Verify the route before answering if the code changed.", "api/org/budget/route.ts"),
    ("You said the session view is a server component. What loads the events?", "SessionViewClient fetches APIs in the browser.", "session-view-client.tsx"),
    ("You said polling was removed. What still polls?", "Sessions list, members, activity, and control while requests are pending.", "frontend poll table"),
    ("You said branch create copies history for speed. Does it?", "No copy. Reads walk the parent.", "branching.ts"),
    ("You said cost on a completed session keeps growing. What cap exists?", "Session cost stops at the session_completed sequence while status is completed.", "budget.ts getSessionCostTotal"),
    ("You said guests are org members. What is their org id?", "Guest users are created with orgId null and are not org members.", "guest-auth.ts"),
    ("You said invite tokens are hashed. How are guest tokens stored?", "guest_invites.token stores the token and it is unique. Say what the schema shows; do not invent hashing if the column is the token itself.", "schema guestInvites"),
    ("You said webhook URLs must be hooks.slack.com. Are localhost URLs accepted?", "Outside production, localhost and 127.0.0.1 are allowed so tests can receive posts.", "core.ts isAllowedWebhookUrl"),
    ("You said the related context panel shows only GitHub. What else can it show?", "Linear issues and Notion pages when those connectors returned items.", "related-context-panel.tsx"),
    ("You said reject still creates the issue and then deletes it. What does reject do?", "Reject records the decision and does not run the connector action.", "resolveCheckpoint"),
    ("You said this study changed product code. Did it?", "No. This handbook is analysis only.", "interview-preparation"),
]))

bulk("Level 8 — Tricky interviewer questions", rows_from([
    ("If Postgres committed and the browser never got the event, is the write lost?", "No. The client can reload events.", "events.ts"),
    ("If the browser got an event that Postgres rolled back, can that happen?", "Publish happens after commit, so a rolled-back append is not published.", "appendSessionEvent"),
    ("Can sequence numbers have gaps?", "A failed insert after allocating a number inside a rolled-back transaction does not consume the number, because allocation and insert share the transaction. Say that only for this function.", "appendSessionEvent"),
    ("Is max(sequence)+1 safe without a lock?", "No. Two transactions can read the same max.", "events.ts"),
    ("Does unique constraint make the lock optional?", "It makes duplicates fail. The lock makes them wait and succeed in order.", "schema"),
    ("Can a user be both member and team_admin?", "If a seat exists, source is member. The seat wins.", "getSessionAccess"),
    ("Can an external collaborator be upgraded by team admin view?", "getSessionAccess denies external members on internal-only sessions with no admin exception.", "session-access.ts"),
    ("Is 404 used to hide private sessions?", "Some denies return 404. A teammate on a private team session can receive request_access instead.", "requireSessionAccess"),
    ("Does hiding the composer hide the API?", "No.", "send-block.ts"),
    ("Can markdown links run script?", "safeUrl rejects javascript:.", "message-text.tsx"),
    ("Is httpOnly enough against XSS?", "It stops cookie theft by script. XSS can still act as the user in the page. Message rendering reduces that risk.", "guest cookie; MessageText"),
    ("Does SameSite=lax stop all CSRF?", "It stops many cross-site POSTs from other sites. It is not a full CSRF analysis.", "guest redeem route"),
    ("Can a guest cookie override a Clerk login?", "requireActor tries Clerk first.", "auth.ts"),
    ("Does mock cost mean the budget is fake?", "Mock turns still write cost_usd, so the meter moves. The numbers are simulated.", "mock-ai.ts; pricing.ts"),
    ("If the model returns an uncited sentence, do users see it?", "Ask drops the answer and keeps sources.", "ask.ts"),
    ("Can ILIKE be injected?", "Drizzle parameters bind values. Ask also escapes LIKE wildcards.", "ask.ts likePattern"),
    ("Is the trigram index a security boundary?", "No. It is performance.", "0021"),
    ("Does demo mode call Slack?", "Slack has no demo connection. It posts only to a configured webhook.", "slack.ts"),
    ("Can a checkpoint required_role be observer?", "Policy creation rejects observer and auditor.", "createCheckpointPolicy"),
    ("Does approving a tool checkpoint rerun the model?", "No. It emits the tool call event.", "resolveCheckpoint"),
    ("Does keyword approval rerun the model?", "Yes, shouldRunAgent.", "resolve route"),
    ("Can two checkpoints be pending?", "Resolve clears pause only when none remain unresolved.", "resolveCheckpoint"),
    ("Is paused_checkpoint the same as completed?", "No. Pause is temporary.", "sessions.status"),
    ("Does reopen delete session_completed?", "No. It appends session_reopened.", "events model"),
    ("Are branch events visible on the parent live channel?", "No. Each session has its own channel.", "realtime.ts"),
    ("Does listSessionsForActor include guest sessions for a Clerk user?", "Guest listing is the magic-link path for guest actors.", "sessions.ts"),
    ("Can ALLOW_DEV_AUTH work when Clerk signed the user in?", "Clerk identity wins when a session exists.", "auth.ts"),
    ("Is placeholder Clerk treated as real?", "hasRealClerkKeys is false if a key contains placeholder.", "auth.ts"),
    ("Does the app use Clerk middleware to redirect anonymous users to sign-in?", "Layouts call auth.protect. The proxy's public matcher only lists /help/roles.", "proxy.ts; layouts"),
    ("If I only read README, what would I get wrong?", "I might miss mock-only paths, schema-only tables, and routes without admin checks.", "README vs source"),
]))

bulk("Level 9 — Real-world scenarios", rows_from([
    ("A customer asks to delete one message for legal reasons. What does the current design say?", "The log is append-only in application code. A legal deletion process is not implemented. Say that, and discuss a separate retention design rather than silently editing history.", "events.ts"),
    ("An admin must investigate a private session. How does the product allow that?", "Team admin view, logged once per day, without giving search or Ask the message text.", "admin-access-log.ts"),
    ("The model provider is down during a workshop.", "Mock mode can continue a demo. Live mode fails the turn. There is no automatic fallback from live to mock in the agent loop.", "agent-loop.ts"),
    ("Slack starts returning 429.", "connectorRequest stores rate_limited_until and later sends are skipped until the window passes.", "core.ts"),
    ("A contractor's guest link leaked.", "Expiry and revoke-by-delete of the invite stop new use. Existing cookies fail when the invite row is gone.", "guest-auth.ts"),
    ("Two pilots request control at once.", "Each request is a row. The controller or owner responds. Duplicate pending requests are limited.", "session-control.ts"),
    ("Finance says the AI bill exceeded the cap.", "Soft-lock refuses new work. It does not stop a session already running.", "budget.ts"),
    ("A user pastes a script tag into chat.", "MessageText shows the characters. The stored payload keeps the original text.", "message-text.tsx"),
    ("Support needs to know who viewed a session as admin.", "admin_session_views and the org audit API.", "admin-access-log.ts"),
    ("A branch experiment failed and must be discarded.", "There is no delete-branch product path documented as a feature. Merge records a decision without rewriting history.", "branching.ts"),
    ("The company wants SSO beyond Clerk.", "Not implemented. Clerk is the sign-in provider.", "auth.ts"),
    ("Legal wants data residency.", "Not implemented. Documented production database is Neon.", "MIGRATIONS.md"),
    ("On-call sees live updates failing in one region.", "Check Redis and SSE. Reads from Postgres can still work.", "realtime.ts"),
    ("A workspace connects the wrong Linear account.", "Revoke clears local credentials and attempts provider revoke for Linear.", "revoke route; oauth.ts"),
    ("Notion pages are missing from related context.", "The integration only sees pages shared with it, and the tool must be Allowed.", "notion.ts; context-spine.ts"),
    ("An incident session should not notify Slack with the title.", "include_session_title defaults false.", "types.ts Slack settings"),
    ("A reviewer must approve a risky phrase.", "A keyword checkpoint policy with required_role reviewer.", "checkpoints.ts"),
    ("The owner is offline and a control request expires.", "If the owner is idle by the thresholds, control can auto-grant. Otherwise the request expires.", "session-control.ts"),
    ("A completed incident needs one more note.", "Reopen, then send. Completed sessions refuse new messages.", "reopen route; events.ts"),
    ("Search is slow after a large import.", "Confirm the trigram index exists with db:status, and measure the query. Do not invent a latency number.", "0021"),
    ("A new engineer adds an API and forgets auth.", "The proxy will not save them. Code review must require requireAppUser or requireActor.", "proxy.ts"),
    ("The team wants mentions.", "Schema for notifications exists. The feature is not built. Say so.", "drizzle/0022"),
    ("A demo to a customer must not pretend to be GPT.", "Mock replies are labeled. Ask shows Demo response.", "mock-ai.ts; ask client"),
    ("Redis memory grows.", "Pub/sub does not store history, but connection counts matter. Measure subscribers.", "realtime.ts"),
    ("The database disk fills.", "Events are never deleted by the app. Retention is an operational gap.", "schema"),
    ("A user switches workspace while a session stream is open.", "The client listens for workspace-changed and aborts the live connection.", "use-session-live.ts"),
    ("An org member is removed while driving.", "Removal revokes control and records control events.", "org-admin.ts"),
    ("The encryption key is rotated.", "No rotation tool is implemented. Old envelopes would need re-encryption.", "crypto-secrets.ts"),
    ("A test passes locally and fails in CI.", "There is no CI workflow. Local Playwright uses one worker and localhost.", "playwright.config.ts"),
    ("Product asks for message edit.", "Out of scope for the current parity rules, and it would break the append-only audit story unless edits are new events.", "project rules; events.ts"),
]))

bulk("Level 10 — Code modification and extension", rows_from([
    ("Add a new session role. What files change?", "permissions.ts, rbac mappings, UI labels, and every capability check. Do not invent the role in one component only.", "permissions.ts; rbac.ts"),
    ("Add a new event type. What must stay true?", "Append through appendSessionEvent. Do not update old rows. Decide whether completed sessions may receive it.", "events.ts"),
    ("Add message search to Ask for handoff only. What filter changes?", "The event_type list in retrieve. Keep the session access filter.", "ask.ts"),
    ("Make tool permission changes admin-only. Where?", "PATCH in src/app/api/org/tools/[id]/route.ts, matching requireWorkspaceAdmin.", "tools route"),
    ("Block ALLOW_DEV_AUTH in production. Where?", "resolveIdentity in auth.ts, in addition to deployment config.", "auth.ts"),
    ("Persist Ask cost. What constraint blocks the obvious design?", "Budget reads session_events, and Ask must not write that table. A new usage table needs a migration.", "budget.ts; ask.ts"),
    ("Wire live embeddings. What must change?", "embeddings.ts, and any retriever that assumes lexical vectors. Keep access filters.", "embeddings.ts"),
    ("Add pagination to the timeline. What API changes?", "GET events needs a limit and cursor by sequence. The client merge logic must keep order.", "events route; session view"),
    ("Move agent turns to Inngest. What stays in the request?", "Auth, send checks, and the user_message append. The model call becomes a job.", "events route; agent-loop.ts"),
    ("Add a unit test for append sequencing. What do you assert?", "Two sequential appends get n and n+1, and a completed session rejects a user_message.", "events.ts"),
    ("Show connector last error in the session panel. What data is already stored?", "connected_tools.last_error. Do not return auth_config.", "schema; listOrgTools"),
    ("Add GitHub to connectorRequest. Why?", "So rate limits and revocations are recorded like the other connectors.", "context-spine.ts; core.ts"),
    ("Implement pins using the existing table. What rules apply?", "Max 5, Owner or Pilot, and pins must not alter session_events.", "drizzle/0026"),
    ("Build the notification inbox. What access rule applies?", "Only sessions where the user has a seat that can read content. Seatless admins must not receive private excerpts.", "session-access.ts"),
    ("Add a skip link. Where?", "The root layout or app shell, targeting the main content.", "layout.tsx; app-shell.tsx"),
    ("Label the composer for screen readers. Where?", "The textarea in session-view-client.tsx.", "session-view-client.tsx"),
    ("Make memory curation admin-only. Where?", "PATCH src/app/api/org/memory/[id]/route.ts.", "memory route"),
    ("Add CI. What must it refuse?", "A non-local database, missing typecheck, and failing Playwright specs.", "playwright.config.ts; db guards"),
    ("Support a second model provider. What currently throws?", "Live agent code rejects modelProvider other than anthropic.", "agent-loop.ts"),
    ("Add live tool calling. What gate must remain?", "authorizeToolInvocation before any side effect, including checkpoints.", "tool-mesh.ts"),
    ("Cap prompt history. Where?", "historyToMessages or the call site before generateText.", "agent-loop.ts"),
    ("Add an index for budget sums. What query benefits?", "session_events joined to sessions filtered by org and created_at.", "budget.ts"),
    ("Invalidate SSE on role change. What already exists?", "signalSessionAccess and access_changed.", "realtime.ts"),
    ("Return 409 when Linear is disconnected. What does the route already do?", "requestLinearIssue throws 409 asking to connect Linear.", "actions.ts"),
    ("Add Notion write support. What product rule applies?", "Writes need a checkpoint, and the current Notion connector is read-only by design.", "types.ts"),
    ("Store Slack channel id separately from the webhook. Where do settings live?", "connected_tools.settings. The webhook stays in the encrypted envelope.", "schema; slack settings"),
    ("Make listAccessibleSessions match getSessionAccess for team_access_role. What function is missing?", "normalizeTeamRole on the list path.", "session-access.ts"),
    ("Delete the unused sessionMemberStillPresent helper. What must you confirm first?", "No callers. The live route uses getSessionAccess.", "sessions.ts; live route"),
    ("Add a database trigger blocking session_events updates. What tests change?", "Local cleanup scripts that delete events would fail and need a privileged path.", "scripts"),
    ("Split the session view component. What state must stay coordinated?", "Events, live ingest, control, and composer block state.", "session-view-client.tsx"),
]))


def question_flow(item, index):
    bits = [
        P(f"{index}. {item['q']}", "Q"),
        P(f"<b>What this tests.</b> {item['testing']}", "A"),
        P(f"<b>Answer.</b> {item['answer']}", "A"),
        P(f"<b>Simple version.</b> {item['simple']}", "A"),
        P(f"<b>Project example.</b> {item['example']}", "A"),
        P(f"<b>Where to look.</b> {item['refs']}", "A"),
        P(f"<b>Follow-up.</b> {item['follow']}", "A"),
        P(f"<b>Follow-up answer.</b> {item['follow_a']}", "A"),
        P(f"<b>Mistake to avoid.</b> {item['mistake']}", "A"),
    ]
    return bits


def handbook(toc_pages=None):
    story = []
    story += [
        Spacer(1, 1.6 * inch),
        P("SOFTWARE ENGINEERING INTERVIEW HANDBOOK", "CoverKicker"),
        P("Multiplayer AI", "CoverTitle"),
        P("A reverse-engineering study guide grounded in the repository, not in the README alone.", "CoverSub"),
        P("Implemented, partial, schema-only, and unverified paths are labeled separately.", "CoverSub"),
        Spacer(1, 0.3 * inch),
        P("How to use this book: read the overview, then the execution traces, then the question bank. When an interviewer pushes, answer from the cited file. If you did not verify a live model or a production deploy, say so.", "Body"),
        PageBreak(),
        h1("Contents"),
    ]
    toc = [
        "1. What you built",
        "2. Architecture",
        "3. Important files",
        "4. Technology choices",
        "5. Frontend",
        "6. Backend and API catalog",
        "7. Database",
        "8. Security",
        "9. Performance and failure",
        "10. AI pipeline",
        "11. DevOps",
        "12. Execution traces",
        "13. Interview question bank",
        "14. Project defense",
        "15. Bugs and debt",
        "16. Future design (proposed, not built)",
        "17. Algorithms in the code",
        "18. Spoken answers",
        "19. Revision sheets",
        "20. Mock interviews",
        "Glossary",
        "21. File-by-file reverse engineering",
        "22. Complete API catalog",
        "23. Schema fields that interviews probe",
        "24. Security findings, one by one",
        "25. Failure scenarios",
        "26. Project defense, with weak and ideal answers",
        "27. Bug and debt register",
        "28. Algorithms and practice problems",
        "29. Abbreviations and terms",
        "30. How to study this repository",
    ]
    for line in toc:
        page = ""
        if toc_pages and line in toc_pages:
            page = f"  ·  {toc_pages[line]}"
        story.append(P(line + page, "TOCEntry"))
    story.append(PageBreak())

    story += [
        h1("1. What you built"),
        h2("Name and problem"),
        P("The package name is multiplayer-ai. The product is a collaborative AI workspace: several people share a session, one person drives the agent at a time, and the system keeps a numbered event log. The problem is that ordinary chat tools do not record who was allowed to speak, who approved a risky step, or what the agent cost."),
        h2("Who it is for"),
        P("Teams doing incident response, architecture decisions, and similar shared work. Guests can be invited to a single session with a time-limited link. The marketing pages exist, but the product surface is the signed-in app."),
        h2("Core features that are implemented"),
    ]
    story += bullets([
        "Clerk sign-in, personal and team workspaces, org invites.",
        "Sessions with six roles, control modes, suggestions, checkpoints, complete and reopen.",
        "Append-only session_events, branches, merge records, handoff briefs.",
        "Live timeline over Redis SSE, with history reads from Postgres.",
        "Budgets, agents, tool permissions, memory curation, patterns, templates.",
        "Search, Activity inbox, Ask, and Linear / Slack / Notion connectors.",
        "Guest magic links and team-admin view logging.",
    ])
    story += [
        h2("Not implemented, even if the database has a table"),
        P("Migrations 0022 through 0027 create notification, group, saved-item, pin, and standup tables. No application module reads them. Say schema-only. Do not demo them as features."),
        h2("User journey"),
        P("Sign in, finish onboarding, land on Sessions, create or open a session, send a message if you hold control, watch the agent reply, resolve checkpoints, hand off, and export the audit CSV. Settings covers tools, policies, budget, memory, and team."),
        h2("Requirements you can defend"),
        P("Functional: multi-user sessions, role checks, ordered history, live updates, human approval gates, cost limits. Non-functional visible in code: local database guard, encrypted connector secrets, markdown without raw HTML, additive migrations. Not yet production-grade: CI, monitoring, and several admin checks."),
        h1("2. Architecture"),
        h2("High-level picture (actual)"),
        code(
            "Browser\n"
            "  |  Clerk cookie / guest cookie\n"
            "  v\n"
            "Next.js  (src/proxy.ts + pages + /api route handlers)\n"
            "  |-- src/lib  auth, access, events, agent, budget, connectors\n"
            "  |-- Postgres  system of record\n"
            "  |-- Redis     pub/sub only\n"
            "  |-- Anthropic optional live model\n"
            "  |-- GitHub / Linear / Notion / Slack\n"
            "  +-- Inngest   scheduled jobs"
        ),
        P("This is a modular monolith. Proposed splits are labeled later and are not the current deployment.", "Caption"),
        h2("Request lifecycle"),
        code(
            "HTTP request\n"
            "  -> proxy.ts (Clerk + onboarding redirect for pages)\n"
            "  -> layout auth.protect for app pages\n"
            "  -> route handler\n"
            "  -> requireAppUser or requireActor\n"
            "  -> requireSessionAccess / role check\n"
            "  -> lib function\n"
            "  -> Postgres, and maybe Redis, model, or connector\n"
            "  -> JSON or stream"
        ),
        h2("Authentication flow"),
        code(
            "Sign-in page -> Clerk\n"
            "  -> requireAppUser\n"
            "  -> users row by clerk_id\n"
            "  -> pending org invite, else personal workspace\n"
            "  -> active_org_id\n"
            "Guest link -> redeem -> HMAC cookie mp_guest_session\n"
            "Dev only: ALLOW_DEV_AUTH=true and header x-dev-clerk-id if no Clerk session"
        ),
        h2("Data relationships (actual tables in schema.ts)"),
        code(
            "users 1---* org_memberships *---1 orgs\n"
            "orgs 1---* sessions 1---* session_events\n"
            "sessions 1---* session_members *---1 users\n"
            "sessions 1---* control_requests\n"
            "sessions *---1 sessions (parent branch)\n"
            "orgs 1---* connected_tools 1---* agent_tool_permissions\n"
            "orgs 1---1 budget_limits\n"
            "sessions 1---* memory_facts (source)\n"
            "Schema-only, not drawn as product features:\n"
            "user_notifications, groups, saved items, pins, standup"
        ),
        h2("Live update flow"),
        code(
            "appendSessionEvent commits\n"
            "  -> Redis PUBLISH session:{id}\n"
            "  -> GET /live SSE session_event\n"
            "  -> client merges by event id\n"
            "  -> if sequence gap, GET /events?since="
        ),
        h2("Deployment picture"),
        P("Documented path: local Next + local Postgres + local Redis. Production notes name Vercel and Neon. There is no Dockerfile and no GitHub Actions workflow. A .vercel directory shows the project was linked; this study did not verify a running deployment."),
        h1("3. Important files"),
        P("The session view client is about 4,700 lines and owns most interactive state. That is a maintainability issue, not a reason to skip it in an interview: say the file is large and name the hooks it uses."),
    ]
    story.append(table(
        ["File", "Responsibility"],
        [
            ["src/proxy.ts", "Clerk middleware and onboarding redirect"],
            ["src/lib/auth.ts", "Identity, dev auth, requireAppUser, requireActor"],
            ["src/lib/sessions/session-access.ts", "Who can see a session"],
            ["src/lib/permissions.ts", "Role capability matrix"],
            ["src/lib/sessions/events.ts", "Append and read the event log"],
            ["src/lib/agent-loop.ts", "Mock or live agent turn"],
            ["src/lib/realtime.ts", "Redis publish and access signals"],
            ["src/lib/budget.ts", "Monthly spend and soft-lock"],
            ["src/lib/tool-mesh.ts", "Tool permissions and checkpoints"],
            ["src/lib/connectors/*", "Linear, Slack, Notion"],
            ["src/components/message-text.tsx", "Only markdown renderer for message text"],
            ["src/app/sessions/[id]/session-view-client.tsx", "Session UI"],
            ["src/db/schema.ts", "Drizzle tables used by the app"],
        ],
        [2.6 * inch, 4.3 * inch],
    ))
    story += [
        Spacer(1, 8),
        h2("appendSessionEvent, step by step"),
        P("Input: session id, event type, actor, payload, optional usage and cost. Output: the inserted row. The function opens a transaction, locks the session, rejects selected writes on completed sessions, computes the next sequence, inserts, commits, then publishes. Time cost is one lock plus a max aggregate plus an insert. The lock is per session, so different sessions do not block each other."),
        code(
            "BEGIN\n"
            "  lock sessions row\n"
            "  if completed and type is message/suggestion: 409\n"
            "  seq = max(max(seq), fork floor) + 1\n"
            "  insert session_events\n"
            "COMMIT\n"
            "publish to Redis (failure does not undo the insert)"
        ),
        h2("getSessionAccess, step by step"),
        P("Load the session. Apply guest rules. If a non-guest membership exists, that role wins. Otherwise, in a team org, owner or admin becomes a synthetic observer with source team_admin. Else team-wide access uses general_access. Else the teammate may request access. Personal workspaces do not grant team-wide visibility."),
        h1("4. Technology choices"),
        P("The repository shows what was used. It does not contain a decision record. The rationale column is the defense you can give, labeled as rationale rather than a quoted decision."),
    ]
    story.append(table(
        ["Used", "Alternative", "Why current fits", "Cost", "Why not the alternative now"],
        [
            ["Next.js App Router", "Vite SPA + Express", "One TypeScript deploy for UI and API", "Server and client boundaries are easy to blur", "A second service is not justified by current size"],
            ["TypeScript", "JavaScript", "Roles and payloads are numerous", "Compile step", "Untyped permission strings would be riskier"],
            ["PostgreSQL", "MongoDB", "Memberships, sequences, transactions", "Schema migrations", "Document store would reimplement joins"],
            ["Drizzle", "Prisma", "Close to SQL, FOR UPDATE is visible", "Less generated ceremony, more manual SQL", "No repo benchmark; switching cost is high"],
            ["Clerk", "Custom auth", "No password storage in this app", "Vendor dependency", "Custom auth is a security project of its own"],
            ["Redis pub/sub", "Timeline polling", "Live fan-out", "Another process to run", "Polling multiplies reads"],
            ["SSE", "WebSockets", "Server-to-client updates", "One-way only", "Commands already use POST"],
            ["REST handlers", "GraphQL", "Fixed operations", "More endpoints", "No multi-client field explosion"],
            ["Inngest", "In-process cron", "Scheduled retries", "Optional local daemon", "On-demand paths already work without it"],
            ["react-markdown", "Raw HTML", "Narrow render surface", "Limited formatting", "Raw HTML is an XSS risk"],
            ["Mock AI default", "Live model only", "Develop without a key", "Live path needs separate proof", "Live-only would block local work"],
            ["Modular monolith", "Microservices", "One access module", "Large client component", "Splitting would risk duplicate access rules"],
        ],
        [1.15*inch, 1.15*inch, 1.6*inch, 1.3*inch, 1.7*inch],
    ))
    story += [
        Spacer(1, 8),
        h1("5. Frontend"),
        P("App pages use server layouts for auth.protect and a client AppShell. Session data is fetched in the browser, not rendered as a server timeline. State is React hooks. There is no Redux or React Query."),
        P("Sending a message: composer submit, useCompletion POST to the stream route, optimistic pending text, stream chunks, then reload events from the last sequence. If the session is paused, the stream route returns 409 and the client shows the error."),
        P("Accessibility that exists: labels on primary nav, command dialog titles, toasts with aria-live. Gaps: no skip link, composer placeholder without a label, activity count without an accessible name."),
        h1("6. Backend and API catalog"),
        P("Handlers are thin. Validation is mostly manual checks on JSON bodies, not a shared schema library. Errors go through jsonError and AuthError status codes. There is no global API rate limiter."),
        P("Representative endpoints:"),
    ]
    story.append(table(
        ["Method and path", "Auth", "What it does"],
        [
            ["POST /api/sessions", "Clerk user", "Create a session in the active workspace"],
            ["GET /api/sessions/:id", "Clerk user", "Session detail; team admin view may be logged"],
            ["POST /api/sessions/:id/events", "Actor with send rights", "Append user message and maybe run the agent"],
            ["POST /api/sessions/:id/stream", "Same", "Streaming agent turn"],
            ["GET /api/sessions/:id/events", "Viewer", "History, optional since"],
            ["GET /api/sessions/:id/live", "Viewer or guest", "SSE"],
            ["POST /api/sessions/:id/checkpoints/:eventId/resolve", "Required role", "Approve or reject"],
            ["POST /api/ask", "Clerk user, not guest", "Cited retrieval"],
            ["GET /api/activity", "Clerk user", "Inbox"],
            ["POST /api/sessions/:id/connectors/linear/issues", "Role that may raise checkpoint", "Request a Linear issue"],
            ["POST /api/org/tools/:id/connection", "Owner or Admin", "Demo connect or Slack webhook"],
            ["GET /api/inngest", "Inngest", "Serve scheduled functions"],
        ],
        [3.1*inch, 1.6*inch, 2.2*inch],
    ))
    story += [
        Spacer(1, 8),
        P("Example create body used by tests: {\"title\":\"Payment latency\",\"general_access\":\"private\"}. Example send body: {\"event_type\":\"user_message\",\"payload\":{\"content\":\"...\"}}. A completed session returns 409. A budget block returns 402. A missing session returns 404."),
        h1("7. Database"),
        P("schema.ts defines 26 tables. Local SQL also has nine tables from 0022–0027 that the ORM file does not export. session_events is unique on (session_id, sequence_number). Message search has a partial GIN trigram index. Embeddings are jsonb, not pgvector."),
        P("Normalization: users, memberships, sessions, and events are separate so a role change does not rewrite history. Denormalization: event payload jsonb, and session status copied onto the session row for fast pause checks. The status must stay consistent with checkpoint events; that is application logic."),
        P("A transaction example is appendSessionEvent. Two concurrent senders on one session serialize on the session row. Duplicate primary keys on memberships are prevented by the composite primary key."),
        P("Indexes worth naming: session event sequence, membership user id, checkpoint policies by org, read markers by user, trigram on message content. Budget sums scan events for the month; that query gets heavier as the log grows."),
        h1("8. Security"),
        h2("Authentication"),
        P("Clerk sessions for members. Guest HMAC cookies, httpOnly, SameSite lax, Secure in production. Dev header auth exists and is not blocked by NODE_ENV. README says disable it before deploy."),
        h2("Authorization"),
        P("Session access and roles are checked in server functions. UI hiding is not the control. Gaps: several org settings mutations and older tool routes do not require Owner or Admin."),
        h2("Injection and XSS"),
        P("Drizzle binds parameters. Ask escapes LIKE wildcards. MessageText does not render raw HTML. Search snippets are text nodes."),
        h2("Secrets"),
        P("Connector tokens use AES-GCM. Do not put keys in client code. .env files are gitignored. This handbook does not repeat any key material."),
        h2("CSRF and CORS"),
        P("Same-origin Next routes and SameSite cookies are the visible controls. A dedicated CSRF token module was not found."),
        h1("9. Performance and failure"),
        P("No performance benchmark is checked into the repo. Measure before quoting numbers. Known costs: full timeline reads, monthly sum of event costs, SSE connection count, and model latency on the request path."),
        P("If Redis dies, history remains and live push stops. If Postgres dies, the product stops. If Anthropic dies, live turns fail; mock mode is a separate configuration, not an automatic failover. If a connector fails, related context records an error status and session create still succeeds."),
        P("Two writers on one session are serialized by the row lock. A crashed request after commit but before the client hears back can be retried by reading events; the client should not assume the POST response is the only copy."),
        h1("10. AI pipeline"),
        code(
            "user message stored\n"
            "  -> keyword checkpoint? pause and stop\n"
            "  -> mock? canned reply\n"
            "  -> else Anthropic generateText or streamText\n"
            "  -> store agent_message with tokens and cost\n"
            "  -> publish"
        ),
        P("Live tool calling is not implemented. Memory extraction and manager decomposition return 501 when mock mode is off. Embeddings stay lexical. Ask in mock mode returns sources and no prose. Live Ask drops any answer whose sentences are not cited. Prompt injection is partly limited because retrieved text is shown as markdown, not executed, but a live model can still be influenced by session text. There is no separate injection classifier."),
        h1("11. DevOps"),
        P("Develop with npm run dev, migrate with npm run db:migrate, test with Playwright. Build does not migrate. Production schema changes are documented as db:migrate:neon. There is no CI workflow, no health-check route identified as a dedicated probe in this study, and no error-tracking SDK in package.json. Rollback of code is a host concern; rollback of append-only data is not a product feature."),
        h1("12. Execution traces"),
        h2("Open a session"),
        code(
            "Click session\n"
            "  -> /sessions/[id] server page requireAppUser + getSessionAccess\n"
            "  -> SessionRouter GET /api/sessions/:id\n"
            "  -> SessionViewClient loadAll\n"
            "  -> GET events, pending decisions, control\n"
            "  -> connect /live\n"
            "  -> render MessageText bubbles"
        ),
        h2("Approve a Linear issue"),
        code(
            "Create Linear issue\n"
            "  -> POST .../connectors/linear/issues\n"
            "  -> requestLinearIssue -> checkpoint_raised, session paused\n"
            "  -> Slack notice if configured\n"
            "  -> required role approves\n"
            "  -> runConnectorAction -> createLinearIssue\n"
            "  -> agent_tool_call with result\n"
            "  -> timeline shows Created Linear issue"
        ),
        h2("Ask in demo mode"),
        code(
            "Submit question\n"
            "  -> POST /api/ask\n"
            "  -> rate limit, parse, list readable sessions\n"
            "  -> ILIKE events + curated facts\n"
            "  -> mode demo, answer null\n"
            "  -> UI Demo response + MessageText excerpts"
        ),
        h1("13. Interview question bank"),
        P("Each question includes what is being tested, an answer, a simpler restatement, a project example, file references, a follow-up, and a mistake. Counts match the requested levels. Answers stay inside what the code supports."),
    ]
    n = 1
    for level, items in LEVELS:
        story.append(h2(f"{level} ({len(items)} questions)"))
        for item in items:
            story += question_flow(item, n)
            n += 1
    story += [
        h1("14. Project defense"),
        h2("Biggest weakness"),
        P("Weak answer: there are no weaknesses. Better: the session client is large. Ideal: name concrete gaps — dev auth without a production guard, uneven admin checks, live AI only partly verified, Ask cost not metered, and schema tables with no product code. Then say what you would fix first."),
        h2("Why not microservices?"),
        P("Ideal: the hard part is one consistent access rule. A monolith keeps that rule in one module. I would extract model and connector workers before splitting session reads."),
        h2("Why is the log append-only?"),
        P("Ideal: the timeline is the audit record. I would not claim the database blocks UPDATE, because it does not. I would add a trigger if the threat model includes stray SQL."),
        h1("15. Bugs and debt"),
    ]
    story.append(table(
        ["Severity", "Finding", "Where"],
        [
            ["High", "ALLOW_DEV_AUTH has no production NODE_ENV guard", "src/lib/auth.ts"],
            ["High", "Several org mutations lack Owner/Admin checks", "agents, budget, policies, templates, patterns, memory"],
            ["Medium", "GitHub connect and tool permission PATCH are not admin-gated", "src/app/api/org/tools"],
            ["Medium", "Any org member can read removal-impact session titles", "GET members/:userId"],
            ["Medium", "Live embeddings silently fall back to mock", "src/lib/embeddings.ts"],
            ["Medium", "Ask live cost is not persisted", "src/lib/ask/ask.ts"],
            ["Low", "schema.ts omits tables 0022–0027", "src/db/schema.ts"],
            ["Low", "sessionMemberStillPresent is unused", "src/lib/sessions/sessions.ts"],
            ["Low", "GitHub search bypasses connectorRequest", "src/lib/context-spine.ts"],
            ["Low", "Session view is a single very large client component", "session-view-client.tsx"],
            ["Info", "RLS enabled with no policies", "drizzle/0000"],
        ],
        [0.9*inch, 3.6*inch, 2.4*inch],
    ))
    story += [
        Spacer(1, 8),
        P("Do not 'fix' these in an interview answer by claiming they are already fixed. Describe the reproduction: call the route as a non-admin member, or set the dev auth flag and send the header without a Clerk session."),
        h1("16. Future design (proposed, not built)"),
        P("Now: production guard on dev auth, admin checks on mutating org routes, persist model cost outside the event log, and CI. At scale: paginate timelines, move model calls to a worker, metrics, and partition or archive old events. Microservices only after those. Notifications, pins, and standup should be built on the existing unused tables without writing message text into the event log."),
        h1("17. Algorithms in the code"),
        P("Sequence allocation is a locked read-max-plus-one, O(1) with the index on (session_id, sequence_number) for the max, plus lock wait. Branch timeline merge is filter, hash-map dedupe, and sort: O(n log n) in the number of visible events. Ask ranking counts word hits, O(events * words) in the SQL expression plus a sort. Access listing is one SQL CASE over sessions the user can reach. Trigram search is index-assisted substring match, not a custom search engine."),
        h2("Practice problem: merge a branch timeline"),
        P("Given parent events and child events with a fork sequence, return the visible timeline. Brute force: copy parent events into the child at fork time. Better: keep parent rows and merge on read, which is what listSessionEvents does. Dry run: parent sequences 1..5, fork at 3, child own events 4 and 5. Visible result is parent 1..3 plus child 4..5."),
        h1("18. Spoken answers"),
        P("Personal biography is not in the repository. Confirm your own background before using a self-introduction. The project answers below use only repository evidence."),
        h3("30 seconds"),
        P("I built Multiplayer AI, a shared workspace where a team works with an AI agent in a session. People have roles, only the current driver can send, risky steps can pause for approval, and every action is an append-only event. The default demo uses mock model replies so the product can be tested without a live key."),
        h3("2 minutes"),
        P("The app is Next.js with Clerk for sign-in and Postgres for the record. A session has members, a controller, and a sequence of events. When someone sends a message, the server locks the session, appends the event, and publishes to Redis so other browsers update over SSE. Checkpoints can pause the session until the required role decides. Budgets sum event costs and refuse new work over the cap. Search, Ask, and the activity inbox only use sessions the caller can already read. Live model calls exist, but much of the verified behavior is the mock path."),
        h3("Hardest technical point"),
        P("The hardest design point is access. A team admin can open a private session, and that view is logged, but search and Ask must not leak the messages. The code does that by filtering the shared session list, not by inventing a second rule in each feature."),
        h3("What I would improve"),
        P("I would block dev auth in production, put Owner/Admin checks on every settings mutation, meter Ask cost, paginate long timelines, and add CI. I would not start by splitting microservices."),
        h1("19. Revision sheets"),
        h2("Project in 60 seconds"),
        P("Governed multiplayer AI sessions. Next.js, Clerk, Postgres, Redis SSE, optional Anthropic, mock by default."),
        h2("Architecture in 60 seconds"),
        P("Browser to Next route to lib to Postgres. Redis only notifies. Inngest runs schedules."),
        h2("Database in 60 seconds"),
        P("session_events is the log. Membership decides access. Sequence is unique per session. 0022–0027 tables are unused."),
        h2("Security in 60 seconds"),
        P("Clerk or guest cookie, then role checks. MessageText for markdown. Secrets encrypted. Dev auth and some admin gaps remain."),
        h2("Top questions to rehearse"),
    ]
    story += bullets([
        "Walk through appendSessionEvent.",
        "Explain member vs team_admin vs team.",
        "Why Ask excludes seatless admins.",
        "What happens if Redis publish fails.",
        "What is mock and what is live.",
        "How a Linear write waits for a checkpoint.",
        "What you would fix before production.",
    ])
    story += [
        h1("20. Mock interviews"),
        h2("Mock 1 — Junior"),
        P("Interviewer: What is a session event? Strong answer: a numbered row in session_events, inserted by appendSessionEvent, never edited by the app. Why it is strong: it names the table and the function. Follow-up: can the user edit it? Answer: no edit path exists."),
        P("Interviewer: How do you sign in? Answer: Clerk, then the app creates or loads users by clerk_id. Follow-up: where are roles stored? Answer: session_members and org_memberships, not in Clerk."),
        h2("Mock 2 — Intermediate"),
        P("Interviewer: Why SSE? Answer: the live channel is server to client; sends are POST; fetch is used so cookies flow. Follow-up: how do you recover a missed event? Answer: sequence gap triggers GET /events?since."),
        P("Interviewer: Show a bug. Answer: permission changes on /api/org/tools/:id are not limited to Owner/Admin, while newer connector routes are. Follow-up: how would you fix it? Answer: call requireWorkspaceAdmin before setToolPermission."),
        h2("Mock 3 — Senior"),
        P("Interviewer: What is the worst production risk? Answer: ALLOW_DEV_AUTH can impersonate if it is left true and the request has no Clerk session, because auth.ts does not check NODE_ENV. Follow-up: is README enough? Answer: no, the code must refuse it."),
        P("Interviewer: Scale this 100x. Answer: I would not start with microservices. I would move model calls off the request, paginate events, and measure SSE connections. Authorization stays in one module."),
        h1("Glossary"),
    ]
    story += bullets([
        "Append-only: new rows only; history is not rewritten.",
        "Checkpoint: a pause that a required session role must resolve.",
        "Controller: the member who may drive the agent right now.",
        "Soft-lock: budget state that refuses new work.",
        "SSE: server-sent events over HTTP.",
        "Source team_admin: seatless team owner or admin viewing as observer.",
        "Mock AI: canned model behavior when MOCK_AI_RESPONSES is not false.",
        "Tool Mesh: per-tool permission allowed, restricted, or requires checkpoint.",
    ])
    story += [
        h1("Last-minute sheet"),
        code(
            "Log: appendSessionEvent, FOR UPDATE, seq unique per session\n"
            "Access: member > team admin view > team visibility > request\n"
            "Search/Ask/Activity: member or team seats only\n"
            "Live: Redis SSE, Postgres history\n"
            "AI: mock unless MOCK_AI_RESPONSES=false\n"
            "Writes to Linear: always checkpoint\n"
            "Slack: outbound webhook, link, no title by default\n"
            "Do not claim: live tools, pgvector, CI, unused Phase 4 tables\n"
            "Fix first: dev auth guard, admin checks, cost meter, pagination"
        ),
        P("The chapters below continue the same evidence standard: source first, README second.", "Caption"),
    ]
    from depth import chapters
    story += chapters(h1, h2, h3, P, bullets, code, table)
    story.append(P("End of handbook. Feature claims were checked against source during preparation of this pack. Proposed fixes are labeled as proposed.", "Caption"))
    return story


def revision():
    story = [
        Spacer(1, 0.8 * inch),
        P("QUICK REVISION GUIDE", "CoverKicker"),
        P("Multiplayer AI", "CoverTitle"),
        P("Sixty-second sheets, question drills, and the last-minute card.", "CoverSub"),
        PageBreak(),
        h1("1. Project in 60 seconds"),
        P("Multiplayer AI is a shared session workspace. Several people work with an agent. Roles decide who may act. One controller drives. Checkpoints pause risky steps. Budgets refuse new work over a monthly cap. History is an append-only event log. The default demo uses mock model replies."),
        h1("2. Architecture in 60 seconds"),
        P("Browser to Next.js proxy, page, or API route. Handlers call src/lib. Postgres is the record. Redis only publishes. Inngest runs schedules. Anthropic is optional. There is no separate Express server."),
        h1("3. Technology stack in 60 seconds"),
        P("Next.js 16 App Router, React 19, TypeScript, Clerk, Drizzle, postgres.js with prepare false, Redis, Inngest, Vercel AI SDK with Anthropic, Tailwind 4, react-markdown, Playwright. No Dockerfile and no GitHub Actions workflow."),
        h1("4. Database in 60 seconds"),
        P("schema.ts has 26 tables. session_events is unique on session and sequence. Membership is (session_id, user_id). Migrations 0022-0027 create unused tables. Local migrate refuses a remote URL. Build does not migrate."),
        h1("5. API flow in 60 seconds"),
        P("POST events or stream checks the actor, send rules, and budget, appends user_message, may pause on a keyword checkpoint, otherwise runs the agent, appends agent_message, and publishes. GET events?since fills gaps. Live updates arrive on SSE."),
        h1("6. Security in 60 seconds"),
        P("Clerk or guest cookie, then getSessionAccess and role checks. MessageText blocks raw HTML. Connector secrets are encrypted. Gaps: ALLOW_DEV_AUTH has no production guard, and several org writes are not Owner/Admin checks."),
        h1("7. Performance in 60 seconds"),
        P("No benchmark is in the repo. Known costs: full timeline reads, monthly cost sums, one Redis subscriber per live stream, and model latency on the request. The per-session row lock does not block other sessions."),
        h1("8. Must-know functions"),
    ]
    story += bullets([
        "requireAppUser — Clerk or dev identity to a users row.",
        "requireActor — Clerk user or guest cookie.",
        "getSessionAccess — member, then team admin view, then team visibility, then request.",
        "appendSessionEvent — lock, sequence, insert, publish.",
        "assertCanSendUserMessage — controller, role, pause, completed, budget.",
        "authorizeToolInvocation — allowed, restricted, or checkpoint.",
        "askAcrossSessions — cited retrieval; demo mode returns sources only.",
        "listSessionEvents — walk parent history up to the fork.",
    ])
    story += [
        h1("9. Top project questions"),
    ]
    story += bullets([
        "Walk through appendSessionEvent, including what happens if Redis publish fails.",
        "Explain member versus team_admin versus team.",
        "Why do Search, Ask, and Activity exclude seatless admins?",
        "Who may send a message, and where is that enforced?",
        "How does a branch show parent history without copying rows?",
        "What is mock and what is live?",
        "How does a Linear issue wait for a checkpoint?",
        "Why is SSE used instead of WebSockets?",
        "What does the proxy not protect?",
        "What would you fix before production?",
    ])
    story += [
        h1("10. Tricky questions"),
    ]
    story += bullets([
        "Append-only is an application rule. There is no update trigger.",
        "An admin can open a private session. That is not a search grant.",
        "Guests cannot use Ask. The route returns 403.",
        "Stream uses requireAppUser. Events GET and POST use requireActor.",
        "Slack is an outgoing webhook, not OAuth.",
        "Notion in this app is read-only search.",
        "Allowed tool permission still checkpoints a write.",
        "Invite tokens are unique text columns. Do not claim hashing without a code read.",
        "RLS is on with no policies. Authorization is TypeScript.",
        "Phase 4 tables are schema, not features.",
    ])
    story += [
        h1("11. Terms and status codes"),
        P("SSE, CAS, RBAC, HMAC, AES-GCM, soft-lock, source team_admin. 402 budget. 403 forbidden. 404 missing or hidden. 409 paused or completed. 429 Ask limit. 501 live path not implemented."),
        h1("12. Complexities to say carefully"),
        P("Next sequence is a locked max plus one. Branch read is ancestor queries plus O(n log n) sort. Ask match is candidate messages times query words. Mock embedding is linear in token text and writes 1536 floats. Do not quote latency numbers."),
        h1("13. Critical files"),
    ]
    story += bullets([
        "src/proxy.ts — onboarding redirect; APIs authenticate themselves.",
        "src/lib/auth.ts — identity.",
        "src/lib/sessions/session-access.ts — visibility.",
        "src/lib/permissions.ts — role matrix.",
        "src/lib/sessions/events.ts — log.",
        "src/lib/agent-loop.ts — mock or live turn.",
        "src/components/message-text.tsx — safe render.",
        "src/db/schema.ts and drizzle/*.sql — model and migrations.",
    ])
    story += [
        h1("14. Design trade-offs"),
    ]
    story += bullets([
        "Modular monolith keeps one access rule; the session client grew large.",
        "Append-only audit makes legal deletion a future design.",
        "Mock default makes demos honest and leaves live behavior separately verified.",
        "Postgres commit before Redis publish prefers durability over instant fan-out.",
        "Clerk avoids password storage and adds a vendor dependency.",
    ])
    story += [
        h1("Do not claim"),
    ]
    story += bullets([
        "Live model tool calling.",
        "Real embedding search or pgvector.",
        "Notifications, pins, groups, saved items, or standup UI.",
        "CI, Docker, or a verified production deploy.",
        "That Ask cost is included in the budget meter.",
        "That every org mutation is admin-only.",
    ])
    story += [
        h1("Last-minute card"),
        code(
            "Log: FOR UPDATE -> seq+1 -> insert -> Redis\n"
            "Access: member > team admin view > team visibility > request\n"
            "Search/Ask/Activity: member or team only\n"
            "Live: SSE over Redis; history from Postgres\n"
            "AI: mock unless MOCK_AI_RESPONSES=false\n"
            "Linear write: always checkpoint\n"
            "Slack: webhook notice, link, title off by default\n"
            "Fix first: dev auth guard, admin checks, Ask cost, pagination"
        ),
    ]
    return story


def file_index():
    story = [
        Spacer(1, 0.8*inch),
        P("PROJECT FILE INDEX", "CoverKicker"),
        P("Important files and responsibilities", "CoverTitle"),
        PageBreak(),
        h1("How to read this index"),
        P("Line counts are from the working tree at generation time. Responsibility is a short label, not a full design review."),
    ]
    rows = []
    inv = "/tmp/src-inventory.txt"
    if os.path.exists(inv):
        with open(inv) as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                count, path = line.split(None, 1)
                rows.append([count, path, responsibility(path)])
    # chunk tables
    story.append(table(["Lines", "File", "Responsibility"], rows[:80], [0.6*inch, 4.3*inch, 2.0*inch]))
    for i in range(80, len(rows), 90):
        story.append(Spacer(1, 8))
        story.append(table(["Lines", "File", "Responsibility"], rows[i:i+90], [0.6*inch, 4.3*inch, 2.0*inch]))
    story += [
        h1("Other important paths"),
    ]
    story += bullets([
        "drizzle/*.sql — migrations 0000 through 0028.",
        "e2e/*.spec.ts — Playwright access and feature specs.",
        "scripts/db-*.mjs — local and Neon migrate guards.",
        "MIGRATIONS.md — how schema ships.",
        "VERIFICATION_STATUS.md — what was actually verified.",
    ])
    return story


def responsibility(path):
    specific = {
        "src/proxy.ts": "Clerk proxy and onboarding redirect",
        "src/lib/auth.ts": "Identity, dev auth, requireAppUser, requireActor",
        "src/lib/guest-auth.ts": "Guest invite redeem and HMAC cookie",
        "src/lib/sessions/session-access.ts": "Session visibility decision",
        "src/lib/sessions/events.ts": "Append and read session_events",
        "src/lib/sessions/send-block.ts": "Who may send, and why not",
        "src/lib/sessions/session-control.ts": "Take, request, expire control",
        "src/lib/permissions.ts": "Session role capability matrix",
        "src/lib/rbac.ts": "Server permission checks",
        "src/lib/agent-loop.ts": "Mock or Anthropic agent turn",
        "src/lib/realtime.ts": "Redis publish and access signals",
        "src/lib/budget.ts": "Monthly spend and soft-lock",
        "src/lib/tool-mesh.ts": "Tool permission and invocation gate",
        "src/lib/crypto-secrets.ts": "AES-GCM connector envelopes",
        "src/lib/ask/ask.ts": "Cross-session cited retrieval",
        "src/lib/activity/inbox.ts": "Activity inbox queries",
        "src/lib/embeddings.ts": "Lexical mock embeddings",
        "src/lib/memory/memory.ts": "Memory extract and curation",
        "src/db/schema.ts": "Drizzle tables used by the app",
        "src/db/index.ts": "Postgres client and localhost guard",
        "src/components/message-text.tsx": "Allow-listed markdown renderer",
        "src/hooks/use-session-live.ts": "SSE client with gap recovery",
        "src/inngest/functions.ts": "Scheduled jobs and graph advance",
        "src/app/sessions/[id]/session-view-client.tsx": "Session UI state and composer",
    }
    if path in specific:
        return specific[path]
    rules = [
        ("/api/sessions/", "Session HTTP route"),
        ("/api/org/tools/", "Connector or tool HTTP route"),
        ("/api/org/", "Workspace settings HTTP route"),
        ("/api/orgs/", "Organization HTTP route"),
        ("/api/", "HTTP route"),
        ("connectors/", "External connector"),
        ("checkpoints", "Approval gate"),
        ("session-control", "Control transfer"),
        ("ask", "Ask feature"),
        ("activity", "Activity inbox"),
        ("components/ui/", "UI primitive"),
        ("page.tsx", "Page"),
        ("layout.tsx", "Layout and page auth shell"),
        ("client.tsx", "Client UI"),
    ]
    for needle, label in rules:
        if needle in path:
            return label
    return "Application module"


def mock_pdf():
    story = [
        Spacer(1, 0.8*inch),
        P("MOCK INTERVIEW QUESTIONS", "CoverKicker"),
        P("Questions and ideal answers", "CoverTitle"),
        PageBreak(),
    ]
    for title, blocks in [
        ("Junior", [
            ("What did you build?", "A multi-user AI session workspace with roles and an event log."),
            ("Where is history stored?", "Postgres table session_events, ordered by sequence_number."),
            ("How do you stop XSS in chat?", "MessageText renders a small markdown subset and never raw HTML."),
            ("What is a primary key on session_members?", "The pair session_id and user_id."),
        ]),
        ("Intermediate", [
            ("Why lock the session row?", "So two appends cannot choose the same next sequence."),
            ("Why exclude team_admin from Ask?", "Admin view of a private session is a logged page open, not a search grant."),
            ("What does a 409 on send mean here?", "Often the session is paused for a checkpoint or already completed."),
            ("How does the UI learn about a new message?", "SSE session_event, with history gap-fill."),
        ]),
        ("Senior", [
            ("Name a real security gap.", "ALLOW_DEV_AUTH is not refused in production by code."),
            ("Name a consistency choice.", "Postgres commit happens before Redis publish."),
            ("What would you not build next?", "Microservices, before worker isolation and pagination."),
            ("What is schema-only?", "Notification, group, saved item, pin, and standup tables."),
        ]),
    ]:
        story.append(h1(title))
        for q, a in blocks:
            story.append(P(q, "Q"))
            story.append(P("Ideal answer: " + a, "A"))
            story.append(P("Why it works: it is specific and does not invent features.", "A"))
    story.append(h1("Mock 1 — Junior Software Engineer"))
    junior = [
        ("What did you build?", "A multi-user AI session workspace with roles, a single driver, checkpoints, and an append-only event log.", "It names the product without calling it a chatbot."),
        ("Where is history stored?", "In Postgres table session_events, ordered by sequence_number.", "The interviewer can open the schema."),
        ("How does a user sign in?", "Clerk signs the user in. The app loads or creates a users row by clerk_id. Session roles are not stored in Clerk.", "Separates authentication from authorization."),
        ("What is the difference between authentication and authorization here?", "Authentication is Clerk or a guest cookie. Authorization is getSessionAccess plus the role matrix.", "Uses this project's functions."),
        ("How do you stop chat XSS?", "MessageText renders a small markdown subset and never raw HTML. javascript links become text.", "Points at the renderer."),
        ("What is the primary key of session_members?", "The pair session_id and user_id.", "Shows the membership model."),
        ("Can an observer send a message?", "No. message.send requires the controller, and observers do not drive.", "Role plus control."),
        ("What does mock mode mean?", "If MOCK_AI_RESPONSES is not false, replies are canned and labeled. It is not a live model call.", "Honesty."),
    ]
    for q, a, why in junior:
        story.append(P(q, "Q"))
        story.append(P("Ideal answer: " + a, "A"))
        story.append(P("Why it works: " + why, "A"))
        story.append(P("Follow-up: show the file. Answer from the cited module, and say if you have not opened it in this conversation.", "A"))

    story.append(h1("Mock 2 — Intermediate Software Engineer"))
    mid = [
        ("Why lock the session row?", "Two appends must not choose the same next sequence. FOR UPDATE serializes writers on that session.", "Names the concurrency mechanism."),
        ("Why exclude team_admin from Ask?", "A seatless admin may open a private session, and that view is logged. Search and Ask still require a member or team source before returning message text.", "The distinction interviewers probe."),
        ("What does 409 on send mean?", "Often the session is paused for a checkpoint or already completed. Read the error body before guessing.", "Status codes are product-specific."),
        ("How does the UI learn about a new message?", "SSE session_event. If the sequence jumps, the client refetches GET /events?since.", "Live path plus recovery."),
        ("Why does stream use requireAppUser while events uses requireActor?", "The stream route is written for a signed-in app user. Guest session reads go through requireActor. Guests still cannot drive.", "File-level difference."),
        ("How is a Linear write approved?", "requestLinearIssue raises a checkpoint. Approval runs createLinearIssue. Reject creates nothing.", "Write path."),
        ("What if Redis publish fails after commit?", "The event remains in Postgres. The client can reload history.", "Durability choice."),
        ("Show a real authorization gap.", "PATCH permission and DELETE on /api/org/tools/:id check the signed-in workspace user, not Owner/Admin. Settings updates on that route do call requireWorkspaceAdmin.", "Specific and current."),
    ]
    for q, a, why in mid:
        story.append(P(q, "Q"))
        story.append(P("Ideal answer: " + a, "A"))
        story.append(P("Why it works: " + why, "A"))
        story.append(P("Follow-up: what would you change? Answer with the smallest code change, and do not claim it is already done.", "A"))

    story.append(h1("Mock 3 — Aggressive senior interview"))
    senior = [
        ("What is the worst production risk?", "ALLOW_DEV_AUTH can impersonate if it is left true, because auth.ts checks the flag and not NODE_ENV.", "A concrete, code-backed risk."),
        ("You said the log is immutable. Show the database enforcement.", "There is none. Application code inserts only. A SQL console can still update rows.", "Refuses an overclaim."),
        ("You said every API is authenticated. What about the proxy?", "proxy.ts does not protect APIs. Each handler must call requireAppUser or requireActor. Guest redeem is intentionally unauthenticated.", "Corrects the absolute claim."),
        ("Scale this 100 times.", "Do not start with microservices. Move model calls off the request, paginate events, measure SSE connections, and keep authorization in one module. No benchmark exists today.", "Scale answer without fake numbers."),
        ("Two users send at once. What fails if you remove the lock?", "Both can read the same max sequence. The unique constraint then makes one insert fail. The lock makes the happy path wait instead.", "Lock versus constraint."),
        ("A seatless admin searches a private message. What broke?", "The member-or-team filter on the shared session list. Opening the session is a separate, logged path.", "Access bug diagnosis."),
        ("Why not microservices?", "The dangerous bug is a duplicated access rule. One module is easier to audit. Extract model and connector workers first.", "Architecture defense."),
        ("What is schema-only?", "Notifications, groups, saved items, pins, and standup tables from migrations 0022-0027. No product reader.", "Stops feature inflation."),
    ]
    for q, a, why in senior:
        story.append(P(q, "Q"))
        story.append(P("Ideal answer: " + a, "A"))
        story.append(P("Why it works: " + why, "A"))
        story.append(P("Cross-question: if you cannot point to the file, say you need to re-read it. Do not invent a control.", "A"))

    story.append(h1("Question bank prompts"))
    story.append(P("The master handbook has the full leveled bank with follow-up answers. The prompts below are for spoken drill."))
    n = 1
    for level, items in LEVELS:
        story.append(h2(level))
        for item in items:
            story.append(P(f"{n}. {item['q']}", "Q"))
            story.append(P(item["answer"], "A"))
            n += 1
    return story


def collect_heading_pages(path, title, story):
    pages = {}

    class TocDoc(BaseDocTemplate):
        def afterFlowable(self, flowable):
            if isinstance(flowable, Paragraph) and flowable.style.name == "H1":
                pages[flowable.getPlainText()] = self.page

    doc = TocDoc(
        path,
        pagesize=letter,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.5 * inch,
        title=title,
    )
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="normal")
    doc.addPageTemplates([
        PageTemplate(id="main", frames=[frame], onPage=lambda c, d: header_footer(c, d, title))
    ])
    doc.build(story)
    return pages


def main():
    os.makedirs(OUT, exist_ok=True)
    handbook_path = os.path.join(OUT, "Software_Engineer_Interview_Master_Handbook.pdf")
    scratch = os.path.join(OUT, ".handbook-pass1.pdf")
    pages = collect_heading_pages(scratch, "Multiplayer AI Interview Handbook", handbook())
    build(handbook_path, "Multiplayer AI Interview Handbook", handbook(pages))
    if os.path.exists(scratch):
        os.remove(scratch)
    build(os.path.join(OUT, "Quick_Revision_Guide.pdf"), "Multiplayer AI Quick Revision", revision())
    build(os.path.join(OUT, "Project_File_Index.pdf"), "Multiplayer AI File Index", file_index())
    build(os.path.join(OUT, "Mock_Interview_Questions.pdf"), "Multiplayer AI Mock Interviews", mock_pdf())
    counts = {name: len(items) for name, items in LEVELS}
    print(counts)
    print("total", sum(counts.values()))


if __name__ == "__main__":
    main()
