import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Connectors (#16): Linear, Slack (outbound only), Notion (read only) behind
 * the Tool Mesh. Slack posts go to a local webhook receiver in this process;
 * Linear and Notion use demo connections that replay recorded fixtures.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("connectors spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Conn!${stamp}Aa1`;
const ownerEmail = `conn.owner.${stamp}+clerk_test@example.com`;
const memberEmail = `conn.member.${stamp}+clerk_test@example.com`;
const observerEmail = `conn.observer.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const sessionTitle = `Payment latency war room ${stamp}`;

let owner: Page;
let member: Page;
let observer: Page;
let orgId = "";
let slackToolId = "";
let linearToolId = "";
let notionToolId = "";
let sessionId = "";

// Local stand-in for hooks.slack.com.
let receiver: Server;
let receiverUrl = "";
let received: Array<{ text: string }> = [];
let receiverMode: "ok" | "rate_limit" | "fail" = "ok";

type Tool = {
  id: string;
  toolName: string;
  permission: string;
  connected: boolean;
  demo: boolean;
  settings: Record<string, unknown>;
  lastError: string | null;
  rateLimitedUntil: string | null;
  revokedAt: string | null;
};

async function tools(page: Page): Promise<Tool[]> {
  const res = await page.request.get("/api/org/tools");
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { tools: Tool[] }).tools;
}

async function toolNamed(page: Page, name: string) {
  const list = await tools(page);
  const found = list.find((t) => t.toolName === name);
  expect(found, `${name} tool exists`).toBeTruthy();
  return found!;
}

async function setPermission(page: Page, toolId: string, permission: string) {
  const res = await page.request.patch(`/api/org/tools/${toolId}`, { data: { permission } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function waitForReceived(count: number) {
  await expect.poll(() => received.length, { timeout: 10000 }).toBeGreaterThanOrEqual(count);
}

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(240000);

  receiver = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      if (receiverMode === "rate_limit") {
        res.writeHead(429, { "Retry-After": "60" });
        res.end("rate limited");
        return;
      }
      if (receiverMode === "fail") {
        res.writeHead(500);
        res.end("boom");
        return;
      }
      try {
        received.push(JSON.parse(body) as { text: string });
      } catch {
        received.push({ text: body });
      }
      res.writeHead(200);
      res.end("ok");
    });
  });
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve));
  receiverUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`;

  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [memberEmail, "Bea"],
    [observerEmail, "Oli"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Conn",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  member = await (await browser.newContext()).newPage();
  observer = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(member, memberEmail);
  await signInToSessions(observer, observerEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Connectors ${Date.now()}` }),
    }).then((r) => r.json());
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    return id;
  });

  for (const [page, email] of [
    [member, memberEmail],
    [observer, observerEmail],
  ] as const) {
    const token = await owner.evaluate(
      async ({ id, email: invited }) => {
        const inv = await fetch(`/api/orgs/${id}/invites`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: invited }),
        }).then((r) => r.json());
        return inv.invite?.token as string;
      },
      { id: orgId, email }
    );
    await page.evaluate(
      async ({ token: inviteToken, id }) => {
        const joined = await fetch(`/api/org-invites/${inviteToken}`, { method: "POST" });
        if (!joined.ok) throw new Error(`join ${joined.status}`);
        await fetch("/api/me/active-workspace", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId: id }),
        });
      },
      { token, id: orgId }
    );
  }

  // A manual policy the Owner can resolve, for checkpoint notices.
  const policy = await owner.request.post("/api/org/checkpoint-policies", {
    data: { name: "Owner sign-off", trigger_type: "manual", trigger_config: {}, required_role: "owner" },
  });
  expect(policy.status(), await policy.text()).toBe(201);

  for (const name of ["linear", "slack", "notion"]) {
    const added = await owner.request.post("/api/org/tools", { data: { tool_name: name } });
    expect(added.status(), await added.text()).toBe(201);
  }
  slackToolId = (await toolNamed(owner, "slack")).id;
  linearToolId = (await toolNamed(owner, "linear")).id;
  notionToolId = (await toolNamed(owner, "notion")).id;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => receiver.close(() => resolve()));
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

test("the settings page lists the three connectors, restricted by default, with scopes and write rules", async () => {
  await owner.goto("/settings/tools");
  for (const name of ["linear", "slack", "notion"]) {
    const card = owner.getByTestId(`connector-${name}`);
    await expect(card).toBeVisible();
    await expect(card.getByTestId("connector-status")).toHaveAttribute("data-connected", "false");
    await expect(card.getByTestId(`permission-${name}-restricted`)).toHaveAttribute("aria-pressed", "true");
  }
  await expect(owner.getByTestId("connector-scopes-linear")).toContainText("read, issues:create");
  await expect(owner.getByTestId("connector-scopes-linear")).toContainText("Writes (always behind a checkpoint): create issue");
  await expect(owner.getByTestId("connector-scopes-notion")).toContainText("No writes");
  await expect(owner.getByTestId("connector-scopes-slack")).toContainText("incoming-webhook");
});

test("only an Owner or Admin can connect; Slack sends nothing while restricted and posts a link once allowed", async () => {
  const denied = await member.request.post(`/api/org/tools/${slackToolId}/connection`, {
    data: { mode: "webhook", webhook_url: receiverUrl },
  });
  expect(denied.status()).toBe(403);

  const bad = await owner.request.post(`/api/org/tools/${slackToolId}/connection`, {
    data: { mode: "webhook", webhook_url: "https://example.com/not-slack" },
  });
  expect(bad.status()).toBe(400);

  const ok = await owner.request.post(`/api/org/tools/${slackToolId}/connection`, {
    data: { mode: "webhook", webhook_url: receiverUrl, channel_label: "#ops" },
  });
  expect(ok.status(), await ok.text()).toBe(201);
  const slack = await toolNamed(owner, "slack");
  expect(slack.connected).toBe(true);

  // The webhook URL never comes back to the browser.
  const raw = await owner.request.get("/api/org/tools").then((r) => r.text());
  expect(raw).not.toContain("127.0.0.1");

  const restricted = await owner.request.post(`/api/org/tools/${slackToolId}/test`);
  expect(restricted.status()).toBe(403);
  expect(received).toHaveLength(0);

  await setPermission(owner, slackToolId, "allowed");
  const sent = await owner.request.post(`/api/org/tools/${slackToolId}/test`);
  expect(sent.status(), await sent.text()).toBe(200);
  await waitForReceived(1);
  expect(received[0].text).toContain("<http://localhost:3000/sessions|Open the workspace>");
});

test("checkpoint and handoff notices carry a link and no title unless the option is on", async () => {
  const created = await owner.request.post("/api/sessions", {
    data: { title: sessionTitle, general_access: "private" },
  });
  expect(created.status(), await created.text()).toBe(201);
  sessionId = ((await created.json()) as { session: { id: string } }).session.id;
  const seat = await owner.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: observerEmail, role: "observer" },
  });
  expect(seat.ok(), await seat.text()).toBeTruthy();

  received = [];
  const raised = await owner.request.post(`/api/sessions/${sessionId}/checkpoints`, { data: {} });
  expect(raised.status(), await raised.text()).toBe(201);
  const checkpointId = ((await raised.json()) as { event: { id: string } }).event.id;
  await waitForReceived(1);
  expect(received[0].text).toContain("A checkpoint is waiting for a decision.");
  expect(received[0].text).toContain(`/sessions/${sessionId}|Open the session>`);
  expect(received[0].text).not.toContain(sessionTitle);

  const resolved = await owner.request.post(
    `/api/sessions/${sessionId}/checkpoints/${checkpointId}/resolve`,
    { data: { decision: "approve" } }
  );
  expect(resolved.ok(), await resolved.text()).toBeTruthy();

  // Turn the title on; the next notice names the session.
  const slack = await toolNamed(owner, "slack");
  const settings = await owner.request.patch(`/api/org/tools/${slackToolId}`, {
    data: { settings: { ...slack.settings, include_session_title: true } },
  });
  expect(settings.ok(), await settings.text()).toBeTruthy();

  received = [];
  const posted = await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: "Latency is back to normal after the cache fix." } },
  });
  expect(posted.ok()).toBeTruthy();
  const handoff = await owner.request.post(`/api/sessions/${sessionId}/handoff`, { data: {} });
  expect(handoff.status(), await handoff.text()).toBe(201);
  await waitForReceived(1);
  expect(received[0].text).toContain("A handoff brief is ready in");
  expect(received[0].text).toContain(sessionTitle);
  expect(received[0].text).not.toContain("cache fix");

  // Muting the handoff notice stops it; a member cannot change settings.
  const memberPatch = await member.request.patch(`/api/org/tools/${slackToolId}`, {
    data: { settings: { ...slack.settings, notify_handoff_ready: false } },
  });
  expect(memberPatch.status()).toBe(403);
  const muted = await owner.request.patch(`/api/org/tools/${slackToolId}`, {
    data: { settings: { ...slack.settings, notify_handoff_ready: false, include_session_title: true } },
  });
  expect(muted.ok()).toBeTruthy();
  received = [];
  await owner.request.post(`/api/sessions/${sessionId}/events`, {
    data: { event_type: "user_message", payload: { content: "One more note." } },
  });
  const handoff2 = await owner.request.post(`/api/sessions/${sessionId}/handoff`, { data: {} });
  expect(handoff2.status()).toBe(201);
  await owner.waitForTimeout(1500);
  expect(received).toHaveLength(0);
});

test("rate limits and failures are recorded and shown; a good send clears them", async () => {
  receiverMode = "rate_limit";
  received = [];
  const limited = await owner.request.post(`/api/org/tools/${slackToolId}/test`);
  expect(limited.status()).toBe(429);
  let slack = await toolNamed(owner, "slack");
  expect(slack.rateLimitedUntil).toBeTruthy();

  receiverMode = "ok";
  const skipped = await owner.request.post(`/api/org/tools/${slackToolId}/test`);
  expect(skipped.status()).toBe(429);
  expect(received).toHaveLength(0);

  await owner.goto("/settings/tools");
  await expect(owner.getByTestId("connector-health-slack")).toHaveAttribute("data-health", "rate_limited");

  // Let the window lapse instead of waiting a minute.
  await sql`update connected_tools set rate_limited_until = now() - interval '1 second' where id = ${slackToolId}::uuid`;
  receiverMode = "fail";
  const failed = await owner.request.post(`/api/org/tools/${slackToolId}/test`);
  expect(failed.status()).toBe(502);
  slack = await toolNamed(owner, "slack");
  expect(slack.lastError).toContain("failed (500)");

  receiverMode = "ok";
  const fine = await owner.request.post(`/api/org/tools/${slackToolId}/test`);
  expect(fine.status(), await fine.text()).toBe(200);
  slack = await toolNamed(owner, "slack");
  expect(slack.lastError).toBeNull();
});

test("Linear and Notion demo connections feed related context only when Allowed", async () => {
  const memberDemo = await member.request.post(`/api/org/tools/${linearToolId}/connection`, {
    data: { mode: "demo" },
  });
  expect(memberDemo.status()).toBe(403);

  for (const id of [linearToolId, notionToolId]) {
    const demo = await owner.request.post(`/api/org/tools/${id}/connection`, { data: { mode: "demo" } });
    expect(demo.status(), await demo.text()).toBe(201);
  }
  expect((await toolNamed(owner, "linear")).demo).toBe(true);

  // Restricted: connected but skipped.
  const restrictedRun = await owner.request.post("/api/sessions", {
    data: { session_template: "incident_response", subject: "payment latency", general_access: "private" },
  });
  expect(restrictedRun.status(), await restrictedRun.text()).toBe(201);
  const restrictedId = ((await restrictedRun.json()) as { session: { id: string } }).session.id;
  const [restrictedCtx] = await sql<{ payload: Record<string, unknown> }[]>`
    select payload from session_events where session_id = ${restrictedId}::uuid and event_type = 'related_context'
  `;
  const restrictedSources = restrictedCtx.payload.sources as Array<{ source: string; status: string }>;
  expect(restrictedSources.find((s) => s.source === "linear")?.status).toBe("not_allowed");
  expect(restrictedSources.find((s) => s.source === "notion")?.status).toBe("not_allowed");
  expect(restrictedSources.find((s) => s.source === "github")?.status).toBe("not_connected");
  expect(restrictedCtx.payload.items).toEqual([]);

  await setPermission(owner, linearToolId, "allowed");
  await setPermission(owner, notionToolId, "allowed");
  const run = await owner.request.post("/api/sessions", {
    data: { session_template: "incident_response", subject: "payment latency", general_access: "private" },
  });
  expect(run.status()).toBe(201);
  const allowedId = ((await run.json()) as { session: { id: string } }).session.id;
  const [ctx] = await sql<{ payload: Record<string, unknown> }[]>`
    select payload from session_events where session_id = ${allowedId}::uuid and event_type = 'related_context'
  `;
  const items = ctx.payload.items as Array<{ source: string; identifier?: string; title: string }>;
  expect(items.some((i) => i.source === "linear" && i.identifier === "OPS-142")).toBe(true);
  expect(items.some((i) => i.source === "notion" && i.title === "Payment latency incident runbook")).toBe(true);
  expect(items.some((i) => i.title.includes("Login timeout"))).toBe(false);

  await owner.goto(`/sessions/${allowedId}`);
  const toggle = owner.getByTestId("template-panel-toggle");
  await expect(toggle).toBeVisible({ timeout: 20000 });
  if ((await toggle.getAttribute("data-open")) !== "true") {
    await toggle.click();
  }
  await expect(owner.getByTestId("related-context-link-linear-OPS-142")).toBeVisible({ timeout: 20000 });
  await expect(owner.getByTestId("related-context-source-linear")).toHaveAttribute("data-status", "ok");
  await expect(owner.getByTestId("related-context-source-github")).toHaveAttribute("data-status", "not_connected");
  sessionId = allowedId;
  const seat = await owner.request.post(`/api/sessions/${sessionId}/members`, {
    data: { email: observerEmail, role: "observer" },
  });
  expect(seat.ok()).toBeTruthy();
});

test("creating a Linear issue waits for a checkpoint; approve creates, reject does not", async () => {
  const denied = await observer.request.post(`/api/sessions/${sessionId}/connectors/linear/issues`, {
    data: { title: "Observer should not" },
  });
  expect(denied.status()).toBe(403);

  const [before] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${sessionId}::uuid and event_type = 'agent_tool_call'
  `;

  const requested = await owner.request.post(`/api/sessions/${sessionId}/connectors/linear/issues`, {
    data: { title: "Add a cache for the checkout price lookup", description: "From the war room." },
  });
  expect(requested.status(), await requested.text()).toBe(202);
  const checkpoint = ((await requested.json()) as { checkpoint: { id: string; payload: Record<string, unknown> } }).checkpoint;
  expect(checkpoint.payload.trigger_type).toBe("tool_call");
  const detail = checkpoint.payload.detail as Record<string, unknown>;
  expect((detail.connector_action as Record<string, unknown>).title).toBe("Add a cache for the checkout price lookup");

  const [paused] = await sql<{ status: string }[]>`select status from sessions where id = ${sessionId}::uuid`;
  expect(paused.status).toBe("paused_checkpoint");

  const approved = await owner.request.post(
    `/api/sessions/${sessionId}/checkpoints/${checkpoint.id}/resolve`,
    { data: { decision: "approve" } }
  );
  expect(approved.ok(), await approved.text()).toBeTruthy();
  const body = (await approved.json()) as {
    agentEvent: { eventType: string; payload: Record<string, unknown> } | null;
  };
  expect(body.agentEvent?.eventType).toBe("agent_tool_call");
  const result = body.agentEvent!.payload.result as Record<string, unknown>;
  expect(result.ok).toBe(true);
  const issue = result.issue as Record<string, string>;
  expect(issue.identifier).toBe("OPS-201");
  expect(issue.title).toBe("Add a cache for the checkout price lookup");

  await owner.goto(`/sessions/${sessionId}`);
  await expect(owner.getByText("Created Linear issue OPS-201", { exact: false }).first()).toBeVisible({ timeout: 20000 });

  // Reject: nothing is created.
  const second = await owner.request.post(`/api/sessions/${sessionId}/connectors/linear/issues`, {
    data: { title: "This one gets rejected" },
  });
  expect(second.status()).toBe(202);
  const secondId = ((await second.json()) as { checkpoint: { id: string } }).checkpoint.id;
  const rejected = await owner.request.post(
    `/api/sessions/${sessionId}/checkpoints/${secondId}/resolve`,
    { data: { decision: "reject" } }
  );
  expect(rejected.ok()).toBeTruthy();
  const [after] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id = ${sessionId}::uuid and event_type = 'agent_tool_call'
  `;
  expect(Number(after.n)).toBe(Number(before.n) + 1);

  // Only existing event types were written.
  const types = await sql<{ event_type: string }[]>`
    select distinct event_type from session_events where session_id = ${sessionId}::uuid
  `;
  for (const row of types) {
    expect([
      "template_state",
      "related_context",
      "checkpoint_raised",
      "checkpoint_resolved",
      "agent_tool_call",
      "member_added",
      "user_message",
      "agent_message",
    ]).toContain(row.event_type);
  }

  // Restricted again: the request is refused before any checkpoint.
  await setPermission(owner, linearToolId, "restricted");
  const refused = await owner.request.post(`/api/sessions/${sessionId}/connectors/linear/issues`, {
    data: { title: "Should be refused" },
  });
  expect(refused.status()).toBe(403);
  await setPermission(owner, linearToolId, "allowed");
});

test("revoke clears the connection; a request then asks to reconnect", async () => {
  const revoked = await owner.request.post(`/api/org/tools/${linearToolId}/revoke`);
  expect(revoked.ok(), await revoked.text()).toBeTruthy();
  const linear = await toolNamed(owner, "linear");
  expect(linear.connected).toBe(false);
  expect(linear.revokedAt).toBeTruthy();
  expect(linear.permission).toBe("allowed");

  const needsConnect = await owner.request.post(`/api/sessions/${sessionId}/connectors/linear/issues`, {
    data: { title: "No connection" },
  });
  expect(needsConnect.status()).toBe(409);

  await owner.goto("/settings/tools");
  await expect(owner.getByTestId("connector-linear").getByTestId("connector-status")).toHaveAttribute(
    "data-connected",
    "false"
  );
  // Reconnecting with demo data works again and clears the revoked mark.
  await owner.getByTestId("connect-demo-linear").click();
  await expect(owner.getByTestId("connector-demo-linear")).toBeVisible();
  expect((await toolNamed(owner, "linear")).revokedAt).toBeNull();
});
