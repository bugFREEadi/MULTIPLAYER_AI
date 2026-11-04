import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Ask: retrieval with citations over what the caller can already read.
 * Mock mode shows results only ("Demo response"). Seat filter matches search:
 * a seatless team admin gets nothing from a private session; a guest is refused.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("ask spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Ask!${stamp}Aa1`;
const ownerEmail = `ask.owner.${stamp}+clerk_test@example.com`;
const adminEmail = `ask.admin.${stamp}+clerk_test@example.com`;
const observerEmail = `ask.observer.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const vaultTitle = `Vault ${stamp}`;
const meadowTitle = `Meadow ${stamp}`;
const topic = `latencybudget${stamp}`;
const vaultLine = `We set the ${topic} to 200ms for the vault`;
const meadowLine = `The ${topic} applies to the meadow too`;
const curatedFact = `Curated: the ${topic} is 200ms`;
const pendingFact = `Pending: the ${topic} might change`;
const rejectedFact = `Rejected: the ${topic} was 900ms`;
const personalFact = `Personal: Ada prefers a ${topic} of 150ms`;

let owner: Page;
let admin: Page;
let observer: Page;
let orgId = "";
let vaultId = "";
let meadowId = "";
let ownerUserId = "";
let adminUserId = "";

type Ask = {
  mode: "demo" | "live";
  answer: string | null;
  note: string | null;
  sources: Array<{ n: number; kind: string; sessionId: string | null; excerpt: string; href: string | null }>;
};

async function ask(page: Page, question: string) {
  const res = await page.request.post("/api/ask", { data: { question } });
  return { status: res.status(), body: (await res.json()) as Ask & { error?: string } };
}

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(240000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [adminEmail, "Aden"],
    [observerEmail, "Oli"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Ask",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  admin = await (await browser.newContext()).newPage();
  observer = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(admin, adminEmail);
  await signInToSessions(observer, observerEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Ask team ${Date.now()}` }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    return id;
  });

  async function invite(email: string) {
    return owner.evaluate(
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
  }
  async function join(page: Page, token: string) {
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
  await join(admin, await invite(adminEmail));
  await join(observer, await invite(observerEmail));

  const members = (await owner.request.get(`/api/orgs/${orgId}/members`).then((r) => r.json())) as {
    members?: Array<{ userId: string; email: string }>;
  };
  adminUserId = members.members?.find((row) => row.email === adminEmail)?.userId ?? "";
  ownerUserId = members.members?.find((row) => row.email === ownerEmail)?.userId ?? "";
  expect(adminUserId && ownerUserId).toBeTruthy();
  const promoted = await owner.request.patch(`/api/orgs/${orgId}/members/${adminUserId}`, {
    data: { orgRole: "admin" },
  });
  expect(promoted.ok(), await promoted.text()).toBeTruthy();

  async function createSession(title: string, generalAccess: string, observerRole?: string) {
    return owner.evaluate(
      async ({ title: t, generalAccess: g, observerEmail: o, observerRole: r }) => {
        const sess = await fetch("/api/sessions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: t, general_access: g }),
        }).then(async (res) => ({ status: res.status, ...(await res.json()) }));
        if (!sess.session?.id) throw new Error(`session ${sess.status}`);
        if (r) {
          const add = await fetch(`/api/sessions/${sess.session.id}/members`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: o, role: r }),
          });
          if (!add.ok) throw new Error(`add ${add.status}`);
        }
        return sess.session.id as string;
      },
      { title, generalAccess, observerEmail, observerRole: observerRole ?? null }
    );
  }
  vaultId = await createSession(vaultTitle, "private", "observer");
  meadowId = await createSession(meadowTitle, "team");

  for (const [id, line] of [
    [vaultId, vaultLine],
    [meadowId, meadowLine],
  ] as const) {
    const posted = await owner.request.post(`/api/sessions/${id}/events`, {
      data: { event_type: "user_message", payload: { content: line } },
    });
    expect(posted.ok(), await posted.text()).toBeTruthy();
  }

  // Memory facts are test data here (extraction output is heuristic).
  await sql`
    insert into memory_facts (org_id, scope, scope_id, fact, status, source_session_id)
    values
      (${orgId}::uuid, 'company', ${orgId}::uuid, ${curatedFact}, 'curated', ${vaultId}::uuid),
      (${orgId}::uuid, 'company', ${orgId}::uuid, ${pendingFact}, 'pending', null),
      (${orgId}::uuid, 'company', ${orgId}::uuid, ${rejectedFact}, 'rejected', null),
      (${orgId}::uuid, 'personal', ${ownerUserId}::uuid, ${personalFact}, 'curated', null)
  `;
});

test.afterAll(async () => {
  await sql`delete from memory_facts where org_id = ${orgId}::uuid`.catch(() => {});
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

test("the Owner gets both messages, the curated fact, and their own personal fact, all cited", async () => {
  const { status, body } = await ask(owner, `What is the ${topic}?`);
  expect(status).toBe(200);
  expect(body.mode).toBe("demo");
  expect(body.answer).toBeNull();
  expect(body.note).toBe("Answer summaries need a live model.");
  const texts = body.sources.map((s) => s.excerpt);
  expect(texts.some((t) => t.includes("200ms for the vault"))).toBe(true);
  expect(texts.some((t) => t.includes("meadow too"))).toBe(true);
  expect(texts).toContain(curatedFact);
  expect(texts).toContain(personalFact);
  expect(texts).not.toContain(pendingFact);
  expect(texts).not.toContain(rejectedFact);
  // Citations are 1..n in order and every message links to its event.
  expect(body.sources.map((s) => s.n)).toEqual(body.sources.map((_, i) => i + 1));
  for (const s of body.sources.filter((x) => x.kind === "message")) {
    expect(s.href).toMatch(new RegExp(`^/sessions/${s.sessionId}#event-[0-9a-f-]+$`));
  }
});

test("a seat Observer reads the private session; a seatless admin gets no message content", async () => {
  const oli = await ask(observer, `What is the ${topic}?`);
  expect(oli.status).toBe(200);
  const oliTexts = oli.body.sources.map((s) => s.excerpt);
  expect(oliTexts.some((t) => t.includes("200ms for the vault"))).toBe(true);
  expect(oliTexts.some((t) => t.includes("meadow too"))).toBe(true);
  // Ada's personal fact is hers alone.
  expect(oliTexts).not.toContain(personalFact);

  const aden = await ask(admin, `What is the ${topic}?`);
  expect(aden.status).toBe(200);
  const adenTexts = aden.body.sources.map((s) => s.excerpt);
  expect(adenTexts.some((t) => t.includes("200ms for the vault"))).toBe(false);
  expect(aden.body.sources.filter((s) => s.sessionId === vaultId)).toEqual([]);
  // The shared access rule treats an unseated admin as an admin on every
  // session, so (as with search) no message content comes back at all.
  expect(aden.body.sources.filter((s) => s.kind === "message")).toEqual([]);
  // Curated company facts are workspace knowledge, not session content.
  expect(adenTexts).toContain(curatedFact);
  expect(adenTexts).not.toContain(personalFact);
});

test("a bad question is refused, nothing is written, and the page shows a demo response", async () => {
  const short = await ask(owner, "hi");
  expect(short.status).toBe(400);
  const long = await ask(owner, "x".repeat(301));
  expect(long.status).toBe(400);

  const [before] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id in (${vaultId}::uuid, ${meadowId}::uuid)
  `;
  await owner.goto("/ask");
  await owner.getByTestId("ask-input").fill(`${topic} decision`);
  await owner.getByTestId("ask-submit").click();
  await expect(owner.getByTestId("ask-demo-note")).toContainText("Demo response", { timeout: 20000 });
  await expect(owner.getByTestId("ask-demo-note")).toContainText("Answer summaries need a live model.");
  await expect(owner.getByTestId("ask-source-message").first()).toBeVisible();
  await expect(owner.getByTestId("ask-citation").first()).toHaveText("[1]");
  // Excerpts render through MessageText, never as HTML.
  const rendered = owner.getByTestId("ask-source-message").first().getByTestId("message-text");
  await expect(rendered).toBeVisible();
  await expect(owner.locator("[data-testid='message-text'] script")).toHaveCount(0);
  const [after] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events where session_id in (${vaultId}::uuid, ${meadowId}::uuid)
  `;
  expect(Number(after.n)).toBe(Number(before.n));

  await owner.getByTestId("ask-source-message").first().getByTestId("ask-source-link").click();
  await expect(owner).toHaveURL(/\/sessions\/[0-9a-f-]+#event-[0-9a-f-]+$/);
});

test("the per-user rate limit answers 429 and does not affect another user", async () => {
  let limited = false;
  for (let i = 0; i < 25; i++) {
    const { status } = await ask(observer, `${topic} again ${i}`);
    if (status === 429) {
      limited = true;
      break;
    }
    expect(status).toBe(200);
  }
  expect(limited).toBe(true);
  const { status } = await ask(owner, `${topic} once more`);
  expect(status).toBe(200);
});

test("a guest is refused", async ({ browser }) => {
  const created = await owner.request.post(`/api/sessions/${meadowId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const context = await browser.newContext();
  const guest = await context.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${invite.invite.token}`);
  expect(redeemed.ok(), await redeemed.text()).toBeTruthy();
  const denied = await guest.request.post("/api/ask", { data: { question: `${topic}?` } });
  expect(denied.status()).toBe(403);
  await context.close();
});
