/**
 * HTTP e2e for Figma-style session access.
 *   node -r ./scripts/shim-server-only.cjs --import tsx scripts/e2e-session-access.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { db } from "../src/db";
import { sql } from "drizzle-orm";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const stamp = Date.now();
const ownerClerk = `e2e-acc-owner-${stamp}`;
const adminClerk = `e2e-acc-admin-${stamp}`;
const memberClerk = `e2e-acc-member-${stamp}`;
const outsiderClerk = `e2e-acc-out-${stamp}`;

type Row = { name: string; ok: boolean; detail?: string };
const results: Row[] = [];
function pass(name: string, detail?: string) {
  results.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
}
function fail(name: string, detail: string) {
  results.push({ name, ok: false, detail });
  console.error(`  ✗ ${name} — ${detail}`);
}

function headers(clerkId: string) {
  return {
    "x-dev-clerk-id": clerkId,
    "x-dev-user-name": clerkId,
    "x-dev-user-email": `${clerkId}@e2e.local`,
  };
}

async function api(clerkId: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...headers(clerkId),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { raw: text.slice(0, 180) };
  }
  return { status: res.status, json };
}

async function accept(clerk: string, orgId: string) {
  const invite = await api(ownerClerk, "POST", `/api/orgs/${orgId}/invites`, {
    email: `${clerk}@e2e.local`,
  });
  const token = (invite.json.invite as { token?: string } | undefined)?.token;
  if (!token) throw new Error(`invite ${clerk} ${invite.status}`);
  const accepted = await api(clerk, "POST", `/api/org-invites/${token}`);
  if (accepted.status !== 200 && accepted.status !== 201) {
    throw new Error(`accept ${clerk} ${accepted.status}`);
  }
  await api(clerk, "POST", "/api/me/active-workspace", { orgId });
}

async function main() {
  let orgId = "";
  const sessionIds: string[] = [];
  try {
    const counts = await db.execute(sql`
      SELECT
        count(*)::int AS sessions,
        count(*) FILTER (WHERE general_access = 'private')::int AS private_sessions,
        count(*) FILTER (
          WHERE general_access = 'private' AND org_id IN (SELECT id FROM orgs WHERE kind = 'personal')
        )::int AS personal_private
      FROM sessions
    `);
    const rows = (Array.isArray(counts) ? counts : counts.rows) as Array<{
      sessions: number;
      private_sessions: number;
      personal_private: number;
    }>;
    const row = rows[0];
    if (row && row.sessions === row.private_sessions && row.personal_private >= 0) {
      pass(
        "Migration: existing sessions are private",
        `${row.private_sessions}/${row.sessions} private`
      );
    } else {
      fail("Migration: existing sessions are private", JSON.stringify(row));
    }

    const created = await api(ownerClerk, "POST", "/api/orgs", {
      name: `Access Team ${stamp}`,
    });
    orgId = (created.json.org as { id: string }).id;
    await accept(adminClerk, orgId);
    await accept(memberClerk, orgId);
    await api(ownerClerk, "POST", "/api/me/active-workspace", { orgId });
    const members = await api(ownerClerk, "GET", `/api/orgs/${orgId}/members`);
    const admin = (
      members.json.members as Array<{ userId: string; email: string | null }>
    ).find((m) => m.email === `${adminClerk}@e2e.local`);
    if (!admin) throw new Error("admin missing");
    const promoted = await api(
      ownerClerk,
      "PATCH",
      `/api/orgs/${orgId}/members/${admin.userId}`,
      { orgRole: "admin" }
    );
    if (promoted.status !== 200) {
      fail("Promote admin", `${promoted.status}`);
    } else pass("Team has Owner, Admin, Member");

    const privateSession = await api(ownerClerk, "POST", "/api/sessions", {
      title: `Private ${stamp}`,
      general_access: "private",
    });
    const privateId = (privateSession.json.session as { id: string }).id;
    sessionIds.push(privateId);

    const memberList = await api(memberClerk, "GET", "/api/sessions");
    const memberIds = (
      (memberList.json.sessions as Array<{ id: string }> | undefined) ?? []
    ).map((s) => s.id);
    if (memberIds.includes(privateId)) {
      fail("Private, M not invited, not in list", "listed");
    } else pass("Private, M not invited, not in list");

    const memberGet = await api(memberClerk, "GET", `/api/sessions/${privateId}`);
    if (
      memberGet.status === 403 &&
      memberGet.json.reason === "request_access"
    ) {
      pass("Private GET is request_access");
    } else {
      fail("Private GET is request_access", `${memberGet.status} ${JSON.stringify(memberGet.json)}`);
    }

    const sse = await fetch(`${BASE}/api/sessions/${privateId}/live`, {
      headers: { ...headers(memberClerk), Accept: "text/event-stream" },
    });
    if (sse.status === 403) pass("Private SSE rejected");
    else fail("Private SSE rejected", `${sse.status}`);
    await sse.body?.cancel();

    const adminGet = await api(adminClerk, "GET", `/api/sessions/${privateId}`);
    const adminAccess = adminGet.json.access as { source?: string; role?: string } | undefined;
    const adminList = await api(adminClerk, "GET", "/api/sessions");
    const adminListed = (
      (adminList.json.sessions as Array<{ id: string }> | undefined) ?? []
    ).some((s) => s.id === privateId);
    if (adminListed && adminGet.status === 200 && adminAccess?.source === "team_admin" && adminAccess.role === "observer") {
      pass("Admin lists and opens private as Observer");
    } else {
      fail(
        "Admin lists and opens private as Observer",
        `${adminGet.status} listed=${adminListed} ${JSON.stringify(adminAccess)}`
      );
    }

    const send = await api(adminClerk, "POST", `/api/sessions/${privateId}/events`, {
      event_type: "user_message",
      payload: { content: "hi" },
    });
    if (send.status === 403 && send.json.code === "role_cannot_send") {
      pass("Admin cannot send");
    } else fail("Admin cannot send", `${send.status} ${send.json.code}`);

    const take = await api(adminClerk, "POST", `/api/sessions/${privateId}/control/take`, {});
    if (take.status === 403) pass("Admin cannot take control");
    else fail("Admin cannot take control", `${take.status}`);

    const join = await api(adminClerk, "POST", `/api/sessions/${privateId}/join`, {
      role: "co_pilot",
    });
    if (join.status === 200) pass("Admin joins as Co-Pilot");
    else fail("Admin joins as Co-Pilot", `${join.status} ${JSON.stringify(join.json)}`);

    const requestControl = await api(
      adminClerk,
      "POST",
      `/api/sessions/${privateId}/control/request`
    );
    if (requestControl.status === 200 || requestControl.status === 201) {
      pass("Joined admin can request control");
    } else {
      fail("Joined admin can request control", `${requestControl.status} ${JSON.stringify(requestControl.json)}`);
    }

    const teamSession = await api(ownerClerk, "POST", "/api/sessions", {
      title: `Team ${stamp}`,
      general_access: "team",
      team_access_role: "observer",
    });
    const teamId = (teamSession.json.session as { id: string }).id;
    sessionIds.push(teamId);

    const mOpen = await api(memberClerk, "GET", `/api/sessions/${teamId}`);
    const mAccess = mOpen.json.access as { source?: string; role?: string } | undefined;
    const mListed = (
      ((await api(memberClerk, "GET", "/api/sessions")).json.sessions as Array<{ id: string }>) ??
      []
    ).some((s) => s.id === teamId);
    const mSend = await api(memberClerk, "POST", `/api/sessions/${teamId}/events`, {
      event_type: "user_message",
      payload: { content: "no" },
    });
    const mSuggest = await api(memberClerk, "POST", `/api/sessions/${teamId}/suggestions`, {
      content: "no",
    });
    if (
      mListed &&
      mOpen.status === 200 &&
      mAccess?.source === "team" &&
      mAccess.role === "observer" &&
      mSend.status === 403 &&
      mSuggest.status === 403
    ) {
      pass("Team session default Observer: M can view, not send or suggest");
    } else {
      fail(
        "Team session default Observer",
        `open=${mOpen.status} ${JSON.stringify(mAccess)} send=${mSend.status} suggest=${mSuggest.status} listed=${mListed}`
      );
    }

    const toReviewer = await api(ownerClerk, "PATCH", `/api/sessions/${teamId}/general-access`, {
      general_access: "team",
      team_access_role: "reviewer",
    });
    const mAfter = await api(memberClerk, "GET", `/api/sessions/${teamId}`);
    const mSuggestOk = await api(memberClerk, "POST", `/api/sessions/${teamId}/suggestions`, {
      content: "a suggestion",
    });
    const events = await api(ownerClerk, "GET", `/api/sessions/${teamId}/events`);
    const changed = (
      (events.json.events as Array<{ eventType: string }> | undefined) ?? []
    ).some((e) => e.eventType === "session_access_changed");
    if (
      toReviewer.status === 200 &&
      (mAfter.json.access as { role?: string })?.role === "reviewer" &&
      (mSuggestOk.status === 200 || mSuggestOk.status === 201) &&
      changed
    ) {
      pass("Default Reviewer: M can suggest, event published");
    } else {
      fail(
        "Default Reviewer",
        `patch=${toReviewer.status} role=${(mAfter.json.access as { role?: string })?.role} suggest=${mSuggestOk.status} event=${changed}`
      );
    }

    const req = await api(memberClerk, "POST", `/api/sessions/${teamId}/access-requests`, {
      requested_role: "co_pilot",
    });
    const requestId = (req.json.request as { id?: string } | undefined)?.id;
    const approved = requestId
      ? await api(ownerClerk, "PATCH", `/api/sessions/${teamId}/access-requests`, {
          request_id: requestId,
          action: "approve",
          role: "co_pilot",
        })
      : { status: 0, json: {} };
    const mMember = await api(memberClerk, "GET", `/api/sessions/${teamId}`);
    const resolved = (
      ((await api(ownerClerk, "GET", `/api/sessions/${teamId}/events`)).json.events as Array<{
        eventType: string;
      }>) ?? []
    ).some((e) => e.eventType === "access_request_resolved");
    if (
      approved.status === 200 &&
      (mMember.json.access as { source?: string; role?: string })?.source === "member" &&
      (mMember.json.access as { role?: string })?.role === "co_pilot" &&
      resolved
    ) {
      pass("Request Co-Pilot approved");
    } else {
      fail(
        "Request Co-Pilot approved",
        `req=${req.status} approve=${approved.status} ${JSON.stringify(mMember.json.access)} resolved=${resolved}`
      );
    }

    await api(ownerClerk, "PATCH", `/api/sessions/${privateId}/general-access`, {
      general_access: "team",
      team_access_role: "observer",
    });
    const gained = await api(memberClerk, "GET", `/api/sessions/${privateId}`);
    await api(ownerClerk, "PATCH", `/api/sessions/${privateId}/general-access`, {
      general_access: "private",
    });
    const lost = await api(memberClerk, "GET", `/api/sessions/${privateId}`);
    if (gained.status === 200 && lost.status === 403 && lost.json.reason === "request_access") {
      pass("Private → Team → Private changes M's access");
    } else {
      fail("Private → Team → Private", `gain=${gained.status} lose=${lost.status} ${lost.json.reason}`);
    }

    const outsider = await api(outsiderClerk, "GET", `/api/sessions/${privateId}`);
    const outsiderPage = await fetch(`${BASE}/sessions/${privateId}`, {
      headers: headers(outsiderClerk),
      redirect: "manual",
    });
    if (outsider.status === 404 && outsiderPage.status !== 200) {
      pass("Outsider is not found");
    } else {
      fail("Outsider is not found", `api=${outsider.status} page=${outsiderPage.status}`);
    }

    const guestInvite = await api(ownerClerk, "POST", `/api/sessions/${teamId}/guest-invites`, {
      role: "observer",
    });
    const guestPath = (guestInvite.json.invite as { invitePath?: string } | undefined)?.invitePath;
    const token = guestPath?.split("/").pop();
    const redeemed = token
      ? await fetch(`${BASE}/api/guest/redeem/${token}`, { method: "POST" })
      : null;
    const setCookies = redeemed?.headers.getSetCookie?.() ?? [];
    const guestCookie =
      setCookies.find((c) => c.startsWith("mp_guest_session="))?.split(";")[0] ??
      "";
    const guestGet = guestCookie
      ? await fetch(`${BASE}/api/sessions/${teamId}`, {
          headers: { cookie: guestCookie },
        })
      : null;
    if (guestInvite.status === 201 && guestGet && guestGet.status === 200) {
      pass("Guest link still opens the session");
    } else {
      fail("Guest link", `invite=${guestInvite.status} get=${guestGet?.status}`);
    }

    await api(ownerClerk, "POST", "/api/me/active-workspace", { orgId });
    await api(adminClerk, "POST", "/api/me/active-workspace", { orgId });
    await api(memberClerk, "POST", "/api/me/active-workspace", { orgId });
    const ownerAnalytics = await api(ownerClerk, "GET", "/api/org/analytics?days=30");
    const adminAnalytics = await api(adminClerk, "GET", "/api/org/analytics?days=30");
    const memberAnalytics = await api(memberClerk, "GET", "/api/org/analytics?days=30");
    const ownerTotal = (
      ownerAnalytics.json.analytics as { sessionVolume?: { total?: number } } | undefined
    )?.sessionVolume?.total;
    const adminTotal = (
      adminAnalytics.json.analytics as { sessionVolume?: { total?: number } } | undefined
    )?.sessionVolume?.total;
    const memberTotal = (
      memberAnalytics.json.analytics as { sessionVolume?: { total?: number } } | undefined
    )?.sessionVolume?.total;
    if (
      ownerAnalytics.status === 200 &&
      typeof ownerTotal === "number" &&
      ownerTotal === adminTotal &&
      typeof memberTotal === "number" &&
      memberTotal < ownerTotal
    ) {
      pass("Analytics scope", `owner=${ownerTotal} member=${memberTotal}`);
    } else {
      fail(
        "Analytics scope",
        `owner=${ownerTotal} admin=${adminTotal} member=${memberTotal} statuses ${ownerAnalytics.status}/${memberAnalytics.status}`
      );
    }

    const memberUser = (
      (await api(ownerClerk, "GET", `/api/orgs/${orgId}/members`)).json.members as Array<{
        userId: string;
        email: string | null;
      }>
    ).find((m) => m.email === `${memberClerk}@e2e.local`);
    const removed = memberUser
      ? await api(ownerClerk, "DELETE", `/api/orgs/${orgId}/members/${memberUser.userId}`)
      : { status: 0 };
    const afterRemove = await api(memberClerk, "GET", `/api/sessions/${teamId}`);
    if (removed.status === 200 && (afterRemove.status === 403 || afterRemove.status === 404)) {
      pass("Removed member loses access");
    } else {
      fail("Removed member loses access", `remove=${removed.status} get=${afterRemove.status}`);
    }

    const workspaces = await api(ownerClerk, "GET", "/api/me/workspaces");
    const personal = (
      (workspaces.json.workspaces as Array<{ orgId: string; kind: string }>) ?? []
    ).find((w) => w.kind === "personal");
    if (personal) {
      await api(ownerClerk, "POST", "/api/me/active-workspace", { orgId: personal.orgId });
      const personalSession = await api(ownerClerk, "POST", "/api/sessions", {
        title: `Personal ${stamp}`,
      });
      const personalId = (personalSession.json.session as { id?: string })?.id;
      if (personalId) sessionIds.push(personalId);
      const blocked = personalId
        ? await api(ownerClerk, "PATCH", `/api/sessions/${personalId}/general-access`, {
            general_access: "team",
          })
        : { status: 0 };
      const outsiderPersonal = personalId
        ? await api(memberClerk, "GET", `/api/sessions/${personalId}`)
        : { status: 0 };
      if (blocked.status === 409 && outsiderPersonal.status === 404) {
        pass("Personal stays private");
      } else {
        fail("Personal stays private", `patch=${blocked.status} other=${outsiderPersonal.status}`);
      }
      await api(ownerClerk, "POST", "/api/me/active-workspace", { orgId });
    } else {
      fail("Personal stays private", "no personal workspace");
    }
  } catch (error) {
    fail("Harness", error instanceof Error ? error.message : String(error));
  } finally {
    try {
    if (orgId) {
      await db.execute(sql`DELETE FROM session_access_requests WHERE session_id IN (SELECT id FROM sessions WHERE org_id = ${orgId})`);
      await db.execute(sql`DELETE FROM control_requests WHERE session_id IN (SELECT id FROM sessions WHERE org_id = ${orgId})`);
      await db.execute(sql`DELETE FROM session_events WHERE session_id IN (SELECT id FROM sessions WHERE org_id = ${orgId})`);
      await db.execute(sql`DELETE FROM session_members WHERE session_id IN (SELECT id FROM sessions WHERE org_id = ${orgId})`);
      await db.execute(sql`DELETE FROM guest_invites WHERE session_id IN (SELECT id FROM sessions WHERE org_id = ${orgId})`);
      await db.execute(sql`DELETE FROM sessions WHERE org_id = ${orgId}`);
      await db.execute(sql`UPDATE users SET active_org_id = NULL WHERE active_org_id = ${orgId}`);
      await db.execute(sql`DELETE FROM org_audit_events WHERE org_id = ${orgId}`);
      await db.execute(sql`DELETE FROM org_invites WHERE org_id = ${orgId}`);
      await db.execute(sql`DELETE FROM org_memberships WHERE org_id = ${orgId}`);
      await db.execute(sql`DELETE FROM orgs WHERE id = ${orgId}`);
    }
    } catch (error) {
      console.error("cleanup", error instanceof Error ? error.message : error);
    }
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} passed`);
    process.exit(failed.length ? 1 : 0);
  }
}

void main();
