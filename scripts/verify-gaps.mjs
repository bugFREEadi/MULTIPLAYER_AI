/**
 * Focused verification:
 * 1) Live multi-tab sync (correct composer selector: Input type=text, not textarea)
 * 2) Two-account org invite → session Reviewer → Suggest/Accept
 * 3) Classify pattern-create (fixture vs UI) — notes only
 */
import "./guard-local-db.mjs";
import { config as loadEnv } from "dotenv";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { chromium } from "playwright";
import { createClerkClient } from "@clerk/backend";
import {
  clerk,
  clerkSetup,
  setupClerkTestingToken,
} from "@clerk/testing/playwright";

loadEnv({ path: ".env.local" });
loadEnv();
if (!process.env.CLERK_PUBLISHABLE_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
  process.env.CLERK_PUBLISHABLE_KEY =
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
}

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const OUT = join(process.cwd(), "tmp-e2e-report/gap-close");
mkdirSync(OUT, { recursive: true });

const stamp = Date.now();
const report = {
  generatedAt: new Date().toISOString(),
  multiTab: /** @type {Record<string, unknown>} */ ({}),
  twoAccount: /** @type {Record<string, unknown>} */ ({}),
  pattern: /** @type {Record<string, unknown>} */ ({}),
  verdicts: /** @type {string[]} */ ([]),
};

function note(msg) {
  console.log(`NOTE: ${msg}`);
  report.verdicts.push(msg);
}

async function shot(page, name) {
  await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true }).catch(() => {});
}

async function waitForLive(page, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const text = await page.locator("body").innerText();
    if (/\bLive\b/.test(text) && !/Connecting…|Connecting\.\.\./.test(text)) {
      return true;
    }
    await page.waitForTimeout(500);
  }
  return false;
}

/** Composer is <Input type="text">, not textarea — that was the prior flake. */
function composer(page) {
  return page.locator('form input[type="text"]').first();
}

function submitBtn(page) {
  return page.getByRole("button", { name: /^(Send|Suggest)$/i }).first();
}

async function signInAs(browser, email, password) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await setupClerkTestingToken({ page });
  await page.goto(`${BASE}/sign-in`, { waitUntil: "domcontentloaded" });
  await clerk.signIn({ page, emailAddress: email });
  await page.goto(`${BASE}/sessions`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  if (page.url().includes("sign-in")) {
    throw new Error(`sign-in failed for ${email}: still on ${page.url()}`);
  }
  return { context, page };
}

async function apiFromPage(page, method, path, body) {
  return page.evaluate(
    async ({ method, path, body }) => {
      const res = await fetch(path, {
        method,
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: body != null ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* ignore */
      }
      return { status: res.status, ok: res.ok, json, text: text.slice(0, 500) };
    },
    { method, path, body }
  );
}

async function runMultiTab(browser, client) {
  note("=== Multi-tab live sync ===");
  const email = `owner.sync.${stamp}+clerk_test@example.com`;
  const password = `SyncPass!${stamp}Aa1`;
  const user = await client.users.createUser({
    emailAddress: [email],
    password,
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });

  try {
    const { context, page: a } = await signInAs(browser, email, password);

    const created = await apiFromPage(a, "POST", "/api/sessions", {
      title: `multi-tab ${stamp}`,
    });
    if (!created.ok) throw new Error(`create session ${created.status} ${created.text}`);
    const sid = created.json.session.id;

    const stream = await apiFromPage(a, "POST", `/api/sessions/${sid}/stream`, {
      prompt: "seed for live sync",
    });
    note(`seed stream status=${stream.status}`);

    await a.goto(`${BASE}/sessions/${sid}`, { waitUntil: "domcontentloaded" });
    const liveA = await waitForLive(a);
    await shot(a, "01-tab-a-live");

    const b = await context.newPage();
    await setupClerkTestingToken({ page: b });
    await b.goto(`${BASE}/sessions/${sid}`, { waitUntil: "domcontentloaded" });
    const liveB = await waitForLive(b);
    await shot(b, "02-tab-b-live");

    // Probe composer element type (regression check vs old textarea assumption)
    const composerInfo = await a.evaluate(() => {
      const form = document.querySelector("form");
      const input = form?.querySelector('input[type="text"]');
      const ta = form?.querySelector("textarea");
      return {
        hasTextInput: Boolean(input),
        hasTextarea: Boolean(ta),
        placeholder: input?.getAttribute("placeholder") || null,
        submitText:
          form?.querySelector("button[type='submit']")?.textContent?.trim() ||
          null,
      };
    });
    note(`composer probe ${JSON.stringify(composerInfo)}`);

    const msg = `live-sync-${stamp}`;
    await composer(a).waitFor({ state: "visible", timeout: 15000 });
    await composer(a).fill(msg);
    await submitBtn(a).click();

    // Wait for message to appear on tab A first (stream/send succeeded)
    const appearedOnA = await a
      .waitForFunction(
        (m) => document.body.innerText.includes(m),
        msg,
        { timeout: 20000 }
      )
      .then(() => true)
      .catch(() => false);

    // Then wait for tab B via live channel (not just poll-reload)
    let appearedOnB = false;
    const start = Date.now();
    while (Date.now() - start < 25000) {
      const t = await b.locator("body").innerText();
      if (t.includes(msg)) {
        appearedOnB = true;
        break;
      }
      await b.waitForTimeout(500);
    }

    await shot(a, "03-tab-a-after-send");
    await shot(b, "04-tab-b-after-sync");

    // Also confirm live SSE is open (both tabs Connecting gone)
    report.multiTab = {
      sid,
      liveA,
      liveB,
      composerInfo,
      appearedOnA,
      appearedOnB,
      verdict:
        appearedOnA && appearedOnB
          ? "PASS — live multi-tab sync works; prior flake was wrong locator (textarea vs input)"
          : appearedOnA && !appearedOnB
            ? "FAIL — message sent on A but B never received via live channel (possible regression)"
            : "FAIL — message did not appear on sender tab A",
    };
    note(String(report.multiTab.verdict));

    await context.close();
  } finally {
    await client.users.deleteUser(user.id).catch(() => {});
  }
}

async function runTwoAccount(browser, client) {
  note("=== Two-account Team invite → Reviewer suggest ===");
  const ownerEmail = `owner.team.${stamp}+clerk_test@example.com`;
  const reviewerEmail = `reviewer.team.${stamp}+clerk_test@example.com`;
  const password = `TeamPass!${stamp}Aa1`;

  const ownerUser = await client.users.createUser({
    emailAddress: [ownerEmail],
    password,
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  const reviewerUser = await client.users.createUser({
    emailAddress: [reviewerEmail],
    password,
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });

  try {
    const owner = await signInAs(browser, ownerEmail, password);
    // Touch API so AppUser + org exist with email stored
    await apiFromPage(owner.page, "GET", "/api/sessions");

    const invite = await apiFromPage(owner.page, "POST", "/api/org/invites", {
      email: reviewerEmail,
    });
    if (!invite.ok) {
      throw new Error(`org invite create ${invite.status} ${invite.text}`);
    }
    const invitePath =
      invite.json?.invite?.inviteUrl ||
      invite.json?.invite?.invitePath ||
      invite.json?.inviteUrlPath;
    // inviteUrl may be absolute; normalize to path
    let path = invitePath;
    if (typeof path === "string" && path.startsWith("http")) {
      path = new URL(path).pathname;
    }
    if (!path && invite.json?.invite?.token) {
      path = `/invite/org/${invite.json.invite.token}`;
    }
    // Some APIs return inviteUrl as full path under invite
    if (!path) {
      // fallback: list invites
      const listed = await apiFromPage(owner.page, "GET", "/api/org/invites");
      const pending = (listed.json?.invites || []).find(
        (i) => i.email === reviewerEmail && !i.accepted
      );
      path = pending?.invitePath;
    }
    note(`org invite path=${path}`);
    if (!path) throw new Error(`no invite path in ${JSON.stringify(invite.json)}`);

    // Reviewer signs in and accepts
    const reviewer = await signInAs(browser, reviewerEmail, password);
    await apiFromPage(reviewer.page, "GET", "/api/sessions"); // ensure user row + email
    await reviewer.page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    await reviewer.page.waitForTimeout(1500);
    await shot(reviewer.page, "10-org-invite");

    const acceptBtn = reviewer.page.getByRole("button", {
      name: /accept|join/i,
    });
    if (await acceptBtn.count()) {
      await acceptBtn.first().click();
      await reviewer.page.waitForTimeout(2500);
    } else {
      // API accept fallback
      const token = path.split("/").pop();
      const acc = await apiFromPage(
        reviewer.page,
        "POST",
        `/api/org-invites/${token}`,
        null
      );
      note(`API accept ${acc.status} ${acc.text}`);
      if (!acc.ok) throw new Error(`accept failed ${acc.status}`);
      await reviewer.page.goto(`${BASE}/sessions`);
    }
    await shot(reviewer.page, "11-after-accept");
    note(`reviewer after accept url=${reviewer.page.url()}`);

    // Owner creates session and adds reviewer by email
    const created = await apiFromPage(owner.page, "POST", "/api/sessions", {
      title: `two-account ${stamp}`,
    });
    const sid = created.json.session.id;
    await apiFromPage(owner.page, "POST", `/api/sessions/${sid}/stream`, {
      prompt: "owner seed for suggest flow",
    });

    const add = await apiFromPage(
      owner.page,
      "POST",
      `/api/sessions/${sid}/members`,
      { email: reviewerEmail, role: "reviewer" }
    );
    note(`add member ${add.status} ${add.text}`);
    if (!add.ok) {
      report.twoAccount = {
        failed: "add-member",
        detail: add,
      };
      throw new Error(`add member failed: ${add.status} ${add.text}`);
    }

    // Reviewer opens session — must see Suggest not Send
    await reviewer.page.goto(`${BASE}/sessions/${sid}`, {
      waitUntil: "domcontentloaded",
    });
    const liveR = await waitForLive(reviewer.page);
    await shot(reviewer.page, "12-reviewer-session");
    const bodyR = await reviewer.page.locator("body").innerText();
    const submitText = await submitBtn(reviewer.page)
      .innerText()
      .catch(() => "");
    const seesSuggest = /^Suggest$/i.test(submitText.trim());
    const seesSend = /^Send$/i.test(submitText.trim());
    note(`reviewer submit label="${submitText.trim()}" live=${liveR}`);

    const suggestion = `reviewer-suggest-${stamp}`;
    await composer(reviewer.page).fill(suggestion);
    await submitBtn(reviewer.page).click();
    await reviewer.page.waitForTimeout(3000);
    await shot(reviewer.page, "13-after-suggest");

    const afterSuggest = await reviewer.page.locator("body").innerText();
    const suggestPosted =
      /Suggestion/i.test(afterSuggest) && afterSuggest.includes(suggestion);

    // Owner accepts suggestion
    await owner.page.goto(`${BASE}/sessions/${sid}`, {
      waitUntil: "domcontentloaded",
    });
    await waitForLive(owner.page);
    await shot(owner.page, "14-owner-sees-suggest");
    const acceptSug = owner.page.getByRole("button", {
      name: /^Accept$/i,
    });
    let accepted = false;
    if (await acceptSug.count()) {
      await acceptSug.first().click();
      await owner.page.waitForTimeout(5000);
      accepted = true;
    } else {
      // Try data-testid if any
      const alt = owner.page.locator(
        '[data-testid*="accept"], button:has-text("Accept")'
      );
      if (await alt.count()) {
        await alt.first().click();
        await owner.page.waitForTimeout(5000);
        accepted = true;
      }
    }
    await shot(owner.page, "15-after-accept-suggest");
    const ownerBody = await owner.page.locator("body").innerText();
    const streamHappened =
      ownerBody.includes(suggestion) || /Acknowledged|MOCK RESPONSE/i.test(ownerBody);

    report.twoAccount = {
      sid,
      invitePath: path,
      addMemberOk: add.ok,
      seesSuggest,
      seesSend,
      suggestPosted,
      accepted,
      streamHappened,
      verdict:
        add.ok && seesSuggest && !seesSend && suggestPosted && accepted
          ? "PASS — two-account invite → Reviewer Suggest → Accept works"
          : `PARTIAL/FAIL — add=${add.ok} suggestLabel=${seesSuggest} sendLabel=${seesSend} posted=${suggestPosted} accepted=${accepted} stream=${streamHappened}`,
    };
    note(String(report.twoAccount.verdict));

    await owner.context.close();
    await reviewer.context.close();
  } finally {
    await client.users.deleteUser(ownerUser.id).catch(() => {});
    await client.users.deleteUser(reviewerUser.id).catch(() => {});
  }
}

async function classifyPattern() {
  note("=== Pattern-create classification ===");
  // UI: patterns-client maps empty selects to null and POSTs without client-side gate.
  // API: normalizeSteps requires agent_id|role|checkpoint_policy_id per step.
  // Test fixture used { type, content } which is invalid shape.
  report.pattern = {
    testFixture:
      "E2E used steps:[{type:'message',content:'...'}] — wrong shape; not a product bug by itself.",
    uiGap:
      "Patterns UI allows submitting steps with agent=None, role=None, policy=None; API then returns 400. Minor UX gap: UI should disable Create until each step has at least one of those fields.",
    action:
      "Do not fix UI now. Fix test fixture to use role or agent_id. Track UI gap as new minor issue.",
  };
  note(report.pattern.action);
}

async function main() {
  await clerkSetup();
  const client = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const browser = await chromium.launch({ headless: true });

  try {
    await runMultiTab(browser, client);
  } catch (e) {
    report.multiTab = { error: String(e).slice(0, 500) };
    note(`multi-tab error: ${e}`);
  }

  try {
    await runTwoAccount(browser, client);
  } catch (e) {
    report.twoAccount = {
      ...(report.twoAccount || {}),
      error: String(e).slice(0, 800),
    };
    note(`two-account error: ${e}`);
  }

  await classifyPattern();

  // Fix pattern fixture in e2e-manual-pass while we're here
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log("\nDONE →", join(OUT, "report.json"));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
