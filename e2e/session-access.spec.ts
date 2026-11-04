import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClerkClient } from "@clerk/backend";
import { signInToSessions } from "./sign-in";
import fs from "fs";
import path from "path";

test.describe.configure({ mode: "serial", timeout: 180000 });

const ART = path.join(process.cwd(), "e2e/artifacts");
fs.mkdirSync(ART, { recursive: true });

const secret = process.env.CLERK_SECRET_KEY;
test.skip(!secret, "CLERK_SECRET_KEY required");

const client = createClerkClient({ secretKey: secret! });
const stamp = Date.now();
const password = `Access!${stamp}Aa1`;

let ownerEmail = "";
let adminEmail = "";
let memberEmail = "";
const clerkIds: string[] = [];

async function signIn(page: Page, email: string) {
  await signInToSessions(page, email);
}

async function user(email: string, first: string) {
  const created = await client.users.createUser({
    emailAddress: [email],
    password,
    firstName: first,
    lastName: "Access",
    skipPasswordChecks: true,
    skipPasswordRequirement: true,
  });
  clerkIds.push(created.id);
}

test.beforeAll(async () => {
  ownerEmail = `acc.owner.${stamp}+clerk_test@example.com`;
  adminEmail = `acc.admin.${stamp}+clerk_test@example.com`;
  memberEmail = `acc.member.${stamp}+clerk_test@example.com`;
  await user(ownerEmail, "Ada");
  await user(adminEmail, "Ari");
  await user(memberEmail, "Mo");
});

test.afterAll(async () => {
  for (const id of clerkIds) {
    await client.users.deleteUser(id).catch(() => {});
  }
});

test("share, join, request, list labels, and personal guests", async ({
  browser,
}: {
  browser: Browser;
}) => {
  const ownerCtx = await browser.newContext();
  const adminCtx = await browser.newContext();
  const memberCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const admin = await adminCtx.newPage();
  const member = await memberCtx.newPage();

  await signIn(owner, ownerEmail);
  await signIn(admin, adminEmail);
  await signIn(member, memberEmail);

  const setup = await owner.evaluate(
    async ({ adminEmail, memberEmail }) => {
      const created = await fetch("/api/orgs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: `Access UI ${Date.now()}` }),
      }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
      const orgId = created.org?.id as string;
      await fetch("/api/me/active-workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId }),
      });
      async function invite(email: string) {
        const inv = await fetch(`/api/orgs/${orgId}/invites`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        }).then((r) => r.json());
        return inv.invite?.token as string;
      }
      return {
        orgId,
        name: created.org?.name as string,
        adminToken: await invite(adminEmail),
        memberToken: await invite(memberEmail),
      };
    },
    { adminEmail, memberEmail }
  );

  await admin.evaluate(async (token) => {
    await fetch(`/api/org-invites/${token}`, { method: "POST" });
  }, setup.adminToken);
  await member.evaluate(async (token) => {
    await fetch(`/api/org-invites/${token}`, { method: "POST" });
  }, setup.memberToken);
  await admin.evaluate(async (orgId) => {
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId }),
    });
  }, setup.orgId);
  await member.evaluate(async (orgId) => {
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId }),
    });
  }, setup.orgId);
  await owner.evaluate(async ({ orgId, adminEmail }) => {
    const members = await fetch(`/api/orgs/${orgId}/members`).then((r) => r.json());
    const admin = (members.members ?? []).find(
      (m: { email?: string }) => m.email === adminEmail
    );
    await fetch(`/api/orgs/${orgId}/members/${admin.userId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgRole: "admin" }),
    });
  }, { orgId: setup.orgId, adminEmail });

  const privateTitle = `Private UI ${stamp}`;
  const created = await owner.evaluate(async (title) => {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, general_access: "private" }),
    });
    return { status: res.status, ...(await res.json()) };
  }, privateTitle);
  const sessionId = created.session.id as string;

  await member.goto("/sessions");
  await expect(member.getByTestId("tab-all-team-sessions")).toBeVisible();
  await member.getByTestId("tab-shared-with-me").click();
  await member.getByTestId("tab-all-team-sessions").click();
  await member.getByTestId("filter-private").click();
  await member.getByTestId("filter-all").click();
  await expect(member.getByText(privateTitle)).toHaveCount(0);
  await member.screenshot({
    path: path.join(ART, "session-access-list-tabs.png"),
    fullPage: true,
  });

  await owner.goto(`/sessions/${sessionId}`);
  await expect(owner.getByRole("heading", { name: privateTitle })).toBeVisible({
    timeout: 15000,
  });
  await owner.getByTestId("share-session").click();
  await expect(owner.getByTestId("share-dialog")).toBeVisible();
  await owner.screenshot({
    path: path.join(ART, "session-access-share-dialog.png"),
  });
  await owner.getByTestId("general-access-select").click();
  await owner
    .locator("[data-slot='select-item']", { hasText: `Everyone in ${setup.name}` })
    .click();
  await expect(owner.getByTestId("everyone-in-team")).toBeVisible();

  await expect(member.getByText(privateTitle)).toBeVisible({ timeout: 15000 });
  await expect(member.getByTestId("my-access").filter({ hasText: "View only · via team" })).toBeVisible();

  const joinTitle = `Admin join ${stamp}`;
  const joinCreated = await owner.evaluate(async (title) => {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, general_access: "private" }),
    });
    return res.json();
  }, joinTitle);
  await admin.goto(`/sessions/${joinCreated.session.id}`);
  await expect(admin.getByTestId("implicit-access-banner")).toBeVisible();
  await admin.screenshot({
    path: path.join(ART, "session-access-implicit-banner.png"),
  });
  await admin.getByTestId("join-role").click();
  await admin.locator("[data-slot='select-item']", { hasText: "Co-Pilot" }).click();
  await admin.getByTestId("join-session").click();
  await expect(admin.getByTestId("implicit-access-banner")).toHaveCount(0);
  await expect(admin.locator("header").getByText("co pilot").first()).toBeVisible();

  await member.goto(`/sessions/${sessionId}`);
  await expect(member.getByTestId("implicit-access-banner")).toContainText(
    "Request to join"
  );
  await member.getByTestId("request-role").click();
  await member.locator("[data-slot='select-item']", { hasText: "Co-Pilot" }).click();
  await member.getByTestId("request-to-join").click();

  await expect(owner.getByTestId("access-request-toast")).toBeVisible({
    timeout: 15000,
  });
  await owner.screenshot({
    path: path.join(ART, "session-access-request-toast.png"),
  });
  await owner.getByTestId("approve-request").click();
  await expect(member.getByTestId("implicit-access-banner")).toHaveCount(0, {
    timeout: 15000,
  });
  await expect(member.locator("header").getByText(/co pilot/i).first()).toBeVisible();

  // Leave the team session page first. Opening a team session (and every
  // poll the page makes while open) switches the active workspace back to
  // that team, which would put the "personal" session in the team org.
  await owner.goto("/sessions");
  await expect(owner.getByTestId("tab-all-team-sessions")).toBeVisible({ timeout: 15000 });
  const personal = await owner.evaluate(async () => {
    const ws = await fetch("/api/me/workspaces").then((r) => r.json());
    const personal = (ws.workspaces ?? []).find(
      (w: { kind: string }) => w.kind === "personal"
    );
    await fetch("/api/me/active-workspace", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId: personal.orgId }),
    });
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Personal share" }),
    });
    return res.json();
  });
  await owner.goto(`/sessions/${personal.session.id}`);
  await owner.getByTestId("share-session").click();
  await expect(
    owner.getByTestId("share-dialog").getByTestId("personal-share-note")
  ).toBeVisible({ timeout: 15000 });

  // The dialog only hides team controls. The server must refuse them too.
  const denied = await owner.evaluate(async (id) => {
    const res = await fetch(`/api/sessions/${id}/general-access`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        general_access: "team",
        team_access_role: "observer",
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      session?: { generalAccess?: string };
    } | null;
    const current = await fetch(`/api/sessions/${id}`).then((r) => r.json());
    return {
      status: res.status,
      error: body?.error ?? "",
      generalAccess: current?.session?.generalAccess as string | undefined,
    };
  }, personal.session.id);
  expect(denied.status).toBe(409);
  expect(denied.error).toMatch(/always private/i);
  expect(denied.generalAccess).toBe("private");
  await expect(owner.getByTestId("general-access")).toHaveCount(0);
  await expect(owner.getByTestId("owners-admins-locked")).toHaveCount(0);

  await ownerCtx.close();
  await adminCtx.close();
  await memberCtx.close();
});
