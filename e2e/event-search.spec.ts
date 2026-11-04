import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import postgres from "postgres";
import { signInToSessions } from "./sign-in";

/**
 * Search reads messages the caller can already list. It does not write
 * events, move the read marker, or feed the command palette.
 */
test.describe.configure({ mode: "serial", timeout: 240000 });

const secret = process.env.CLERK_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
test.skip(!secret || !dbUrl, "CLERK_SECRET_KEY and DATABASE_URL required");

const dbHost = new URL(dbUrl!).hostname;
if (dbHost !== "localhost" && dbHost !== "127.0.0.1") {
  throw new Error("event-search spec refuses a non-local DATABASE_URL");
}

const client = createClerkClient({ secretKey: secret! });
const sql = postgres(dbUrl!, { prepare: false, max: 1 });
const stamp = Date.now();
const password = `Search!${stamp}Aa1`;
const ownerEmail = `search.owner.${stamp}+clerk_test@example.com`;
const mateEmail = `search.mate.${stamp}+clerk_test@example.com`;
const clerkIds: string[] = [];
const harborTitle = `Harbor ${stamp}`;
const meadowTitle = `Meadow ${stamp}`;
const hidden = `hidden${stamp}`;
const paletteBody = `paletteonly${stamp}`;
const unsent = `unsent${stamp}`;

let owner: Page;
let mate: Page;
let orgId = "";
let harborId = "";
let meadowId = "";

type Hit = {
  sessionId: string;
  sessionTitle: string;
  author: string;
  snippet: string;
};

test.beforeAll(async ({ browser }: { browser: Browser }, testInfo) => {
  testInfo.setTimeout(180000);
  for (const [email, first] of [
    [ownerEmail, "Ada"],
    [mateEmail, "Bea"],
  ] as const) {
    const created = await client.users.createUser({
      emailAddress: [email],
      password,
      firstName: first,
      lastName: "Search",
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    clerkIds.push(created.id);
  }
  owner = await (await browser.newContext()).newPage();
  mate = await (await browser.newContext()).newPage();
  await signInToSessions(owner, ownerEmail);
  await signInToSessions(mate, mateEmail);

  orgId = await owner.evaluate(async () => {
    const created = await fetch("/api/orgs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Search team ${Date.now()}` }),
    }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const id = created.org?.id as string;
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: id }),
    });
    return id;
  });

  const token = await owner.evaluate(
    async ({ id, email }) => {
      const inv = await fetch(`/api/orgs/${id}/invites`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      }).then((r) => r.json());
      return inv.invite?.token as string;
    },
    { id: orgId, email: mateEmail }
  );
  await mate.evaluate(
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

  async function makeSession(title: string, memberEmail?: string) {
    return owner.evaluate(
      async ({ title: sessionTitle, email }) => {
        const sess = await fetch("/api/sessions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: sessionTitle, general_access: "private" }),
        }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
        if (!sess.session?.id) throw new Error(`session ${sess.status}`);
        const id = sess.session.id as string;
        if (email) {
          const add = await fetch(`/api/sessions/${id}/members`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email, role: "co_pilot" }),
          });
          if (!add.ok) throw new Error(`add ${add.status}`);
        }
        return id;
      },
      { title, email: memberEmail ?? "" }
    );
  }

  harborId = await makeSession(harborTitle);
  meadowId = await makeSession(meadowTitle, mateEmail);

  const harborPost = await owner.request.post(`/api/sessions/${harborId}/events`, {
    data: {
      event_type: "user_message",
      payload: {
        content: `deploy the lantern ${paletteBody}`,
        secret: hidden,
      },
    },
  });
  expect(harborPost.ok(), await harborPost.text()).toBeTruthy();

  const meadowPost = await owner.request.post(`/api/sessions/${meadowId}/events`, {
    data: {
      event_type: "user_message",
      payload: { content: "lantern on the hill" },
    },
  });
  expect(meadowPost.ok(), await meadowPost.text()).toBeTruthy();

  const [ownerRow] = await sql<{ id: string }[]>`
    select id from users where clerk_id = ${clerkIds[0]}
  `;
  const [mateRow] = await sql<{ id: string }[]>`
    select id from users where clerk_id = ${clerkIds[1]}
  `;
  await sql`
    update sessions set controller_user_id = ${mateRow!.id}::uuid
    where id = ${meadowId}::uuid
  `;
  const matePost = await mate.request.post(`/api/sessions/${meadowId}/events`, {
    data: {
      event_type: "user_message",
      payload: { content: "lantern from the copilot" },
    },
  });
  expect(matePost.ok(), await matePost.text()).toBeTruthy();
  await sql`
    update sessions set controller_user_id = ${ownerRow!.id}::uuid
    where id = ${meadowId}::uuid
  `;
});

test.afterAll(async () => {
  for (const id of clerkIds) await client.users.deleteUser(id).catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
});

async function search(page: Page, q: string) {
  const res = await page.request.get(`/api/sessions/search?q=${encodeURIComponent(q)}`);
  return res;
}

async function hits(page: Page, q: string) {
  const res = await search(page, q);
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { results: Hit[] }).results;
}

async function eventCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from session_events
    where session_id = ${harborId} or session_id = ${meadowId}
  `;
  return Number(row?.n ?? 0);
}

function utcDay(offset: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

test("a member finds the message, and someone who cannot view the session does not", async () => {
  const found = await hits(owner, "deploy");
  expect(found.some((hit) => hit.sessionId === harborId && /deploy/i.test(hit.snippet))).toBe(
    true
  );
  expect(found.some((hit) => hit.snippet.includes(hidden))).toBe(false);

  const hiddenHits = await hits(owner, hidden);
  expect(hiddenHits).toEqual([]);

  const outsider = await hits(mate, "deploy");
  expect(outsider.some((hit) => hit.sessionId === harborId)).toBe(false);

  const completed = await owner.request.post(`/api/sessions/${harborId}/complete`);
  expect(completed.ok(), await completed.text()).toBeTruthy();
  const still = await hits(owner, "deploy");
  expect(still.some((hit) => hit.sessionId === harborId)).toBe(true);
});

test("from: matches the display name, and in: matches one session title", async () => {
  const ada = await hits(owner, "from:Ada");
  expect(ada.length).toBeGreaterThan(0);
  expect(ada.every((hit) => hit.author.toLowerCase().includes("ada"))).toBe(true);
  expect(ada.some((hit) => hit.snippet.includes("copilot"))).toBe(false);

  const byEmail = await hits(owner, `from:search.mate.${stamp}`);
  expect(byEmail).toEqual([]);

  const harbor = await hits(owner, "lantern in:Harbor");
  expect(harbor.length).toBeGreaterThan(0);
  expect(harbor.every((hit) => hit.sessionTitle.includes("Harbor"))).toBe(true);
  expect(harbor.some((hit) => hit.sessionId === meadowId)).toBe(false);

  const meadow = await hits(owner, "lantern in:Meadow");
  expect(meadow.length).toBeGreaterThan(0);
  expect(meadow.every((hit) => hit.sessionTitle.includes("Meadow"))).toBe(true);
  expect(meadow.some((hit) => hit.sessionId === harborId)).toBe(false);
});

test("after: and before: bound the day, and a bad date is rejected", async () => {
  const today = utcDay(0);
  const tomorrow = utcDay(1);
  const yesterday = utcDay(-1);

  expect(await hits(owner, `deploy after:${tomorrow}`)).toEqual([]);
  expect(await hits(owner, `deploy before:${yesterday}`)).toEqual([]);
  const inside = await hits(owner, `deploy after:${today} before:${tomorrow}`);
  expect(inside.some((hit) => hit.sessionId === harborId)).toBe(true);

  const bad = await search(owner, "deploy before:2026-02-31");
  expect(bad.status()).toBe(400);
});

test("search writes no event and does not move the read marker", async () => {
  const marked = await owner.request.post(`/api/sessions/${harborId}/read-marker`, {
    data: { action: "read" },
  });
  expect(marked.ok(), await marked.text()).toBeTruthy();
  const marker = (await owner.request.get(`/api/sessions/${harborId}/read-marker`).then((r) => r.json())) as {
    lastReadSeq: number;
  };
  const before = await eventCount();
  await hits(owner, "deploy");
  expect(await eventCount()).toBe(before);
  const after = (await owner.request.get(`/api/sessions/${harborId}/read-marker`).then((r) => r.json())) as {
    lastReadSeq: number;
  };
  expect(after.lastReadSeq).toBe(marker.lastReadSeq);
});

test("the command palette ignores the message body, and a row opens the session", async () => {
  await owner.goto("/sessions");
  await expect(owner.getByTestId("event-search")).toBeVisible({ timeout: 15000 });

  const palette = owner.getByTestId("command-palette");
  await expect(async () => {
    if (!(await palette.isVisible())) await owner.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20000 });
  await owner.getByTestId("command-palette-input").fill(paletteBody);
  await expect(palette.getByText("No matches.")).toBeVisible();
  await expect(palette.getByTestId("command-palette-session")).toHaveCount(0);
  await owner.keyboard.press("Escape");

  await owner.getByTestId("event-search").fill(`nomatch${stamp}`);
  await owner.getByTestId("event-search-submit").click();
  await expect(owner.getByTestId("event-search-empty")).toHaveText("No matching events.");

  await owner.goto(`/sessions/${meadowId}`);
  const composer = owner.locator("form.composer textarea");
  await expect(composer).toBeEditable({ timeout: 25000 });
  await composer.fill(unsent);
  await owner.goto("/sessions");
  await owner.getByTestId("event-search").fill(unsent);
  await owner.getByTestId("event-search-submit").click();
  await expect(owner.getByTestId("event-search-empty")).toHaveText("No matching events.");

  await owner.getByTestId("event-search").fill("deploy");
  await owner.getByTestId("event-search-submit").click();
  const row = owner
    .getByTestId("event-search-row")
    .filter({ hasText: harborTitle })
    .filter({ hasText: "Ada" })
    .first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await expect(row.getByTestId("event-search-snippet")).toContainText(/deploy/i);
  await row.click();
  await expect(owner).toHaveURL(new RegExp(`/sessions/${harborId}`), { timeout: 15000 });
});

test("a guest request is refused and the search box stays hidden", async ({ browser }) => {
  const created = await owner.request.post(`/api/sessions/${meadowId}/guest-invites`, {
    data: { role: "observer" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const invite = (await created.json()) as { invite: { token: string } };
  const context = await browser.newContext();
  const guest = await context.newPage();
  const redeemed = await guest.request.post(`/api/guest/redeem/${invite.invite.token}`);
  expect(redeemed.ok(), await redeemed.text()).toBeTruthy();
  const denied = await guest.request.get("/api/sessions/search?q=deploy");
  expect(denied.status()).toBe(403);
  await guest.goto("/sessions");
  await expect(guest.getByTestId("event-search")).toHaveCount(0);
  await context.close();
});

test("a long query is refused, a backslash matches literally, and the 51st match is signalled", async () => {
  const tooLong = await search(owner, "a".repeat(201));
  expect(tooLong.status()).toBe(400);
  const justRight = await search(owner, "a".repeat(200));
  expect(justRight.ok(), await justRight.text()).toBeTruthy();

  const slashBody = `path C:\\temp\\share${stamp}`;
  const slashPost = await owner.request.post(`/api/sessions/${meadowId}/events`, {
    data: { event_type: "user_message", payload: { content: slashBody } },
  });
  expect(slashPost.ok(), await slashPost.text()).toBeTruthy();
  const slashHits = await hits(owner, `\\temp\\share${stamp}`);
  expect(slashHits.some((hit) => hit.snippet.includes(`C:\\temp\\share${stamp}`))).toBe(true);
  expect(await hits(owner, `temp_share${stamp}`)).toEqual([]);

  const manyWord = `many${stamp}`;
  const onlyWord = `onlyone${stamp}`;
  for (let i = 0; i < 51; i += 1) {
    const posted = await owner.request.post(`/api/sessions/${meadowId}/events`, {
      data: {
        event_type: "user_message",
        payload: { content: `${manyWord} ${i === 0 ? onlyWord : "again"}` },
      },
    });
    expect(posted.ok(), await posted.text()).toBeTruthy();
  }
  const res = await search(owner, manyWord);
  expect(res.ok(), await res.text()).toBeTruthy();
  const body = (await res.json()) as { results: Hit[]; hasMore: boolean };
  expect(body.results).toHaveLength(50);
  expect(body.hasMore).toBe(true);

  // The mock agent echoes each message, so from: narrows to the human row.
  const one = await search(owner, `${manyWord} ${onlyWord} from:Ada`);
  const oneBody = (await one.json()) as { results: Hit[]; hasMore: boolean };
  expect(oneBody.results).toHaveLength(1);
  expect(oneBody.hasMore).toBe(false);

  await owner.goto("/sessions");
  await owner.getByTestId("event-search").fill(manyWord);
  await owner.getByTestId("event-search-submit").click();
  await expect(owner.getByTestId("event-search-more")).toContainText("first 50 matches");
  await expect(owner.getByTestId("event-search-row")).toHaveCount(50);
});
