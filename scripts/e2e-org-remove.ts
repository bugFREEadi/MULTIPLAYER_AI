/**
 * Real HTTP e2e: org settings + remove member with live SSE.
 * Requires: running next dev, ALLOW_DEV_AUTH=true, Redis.
 *
 *   node -r ./scripts/shim-server-only.cjs --import tsx scripts/e2e-org-remove.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const stamp = Date.now();
const PREFIX = `e2e-orgrem-${stamp}`;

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

function headers(clerkId: string, extra?: Record<string, string>) {
  return {
    "x-dev-clerk-id": clerkId,
    "x-dev-user-name": clerkId.includes("owner") ? "E2E Owner" : "E2E Teammate",
    "x-dev-user-email": `${clerkId}@e2e.local`,
    ...(extra ?? {}),
  };
}

async function api(
  clerkId: string,
  method: string,
  path: string,
  body?: unknown
) {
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
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return {
    status: res.status,
    contentType: res.headers.get("content-type") ?? "",
    json: json as Record<string, unknown>,
  };
}

type SseEvent = { event: string; data: string; at: number };

async function openSse(
  clerkId: string,
  sessionId: string,
  bag: SseEvent[],
  signal: AbortSignal
) {
  const res = await fetch(`${BASE}/api/sessions/${sessionId}/live`, {
    headers: {
      ...headers(clerkId),
      Accept: "text/event-stream",
    },
    signal,
    cache: "no-store",
  });
  if (!res.ok || !res.body) {
    throw new Error(`SSE ${clerkId} failed ${res.status}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  void (async () => {
    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        for (;;) {
          const sep = buf.indexOf("\n\n");
          if (sep < 0) break;
          const raw = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          let event = "message";
          let data = "";
          for (const line of raw.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (event === "ping") continue;
          bag.push({ event, data, at: Date.now() });
        }
      }
    } catch {
      /* aborted */
    }
  })();
  // wait for ready
  const start = Date.now();
  while (Date.now() - start < 4000) {
    if (bag.some((e) => e.event === "ready")) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`SSE ${clerkId} no ready`);
}

function waitFor(
  bag: SseEvent[],
  pred: (e: SseEvent) => boolean,
  ms: number
): Promise<SseEvent | null> {
  const start = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const hit = bag.find(pred);
      if (hit) return resolve(hit);
      if (Date.now() - start > ms) return resolve(null);
      setTimeout(tick, 40);
    };
    tick();
  });
}

async function cleanup(orgId: string | null) {
  console.log("\n=== Cleanup ===");
  const { db } = await import("../src/db");
  const { sql } = await import("drizzle-orm");
  await db.execute(sql`
    UPDATE users SET active_org_id = NULL
    WHERE clerk_id LIKE ${PREFIX + "%"}
       OR active_org_id IN (
         SELECT id FROM orgs WHERE name LIKE ${PREFIX + "%"}
       )
  `);
  if (orgId) {
    await db.execute(sql`
      UPDATE users SET active_org_id = NULL WHERE active_org_id = ${orgId}
    `);
    await db.execute(sql`
      DELETE FROM control_requests WHERE session_id IN (
        SELECT id FROM sessions WHERE org_id = ${orgId}
      )
    `);
    await db.execute(sql`
      DELETE FROM session_events WHERE session_id IN (
        SELECT id FROM sessions WHERE org_id = ${orgId}
      )
    `);
    await db.execute(sql`
      DELETE FROM session_members WHERE session_id IN (
        SELECT id FROM sessions WHERE org_id = ${orgId}
      )
    `);
    await db.execute(sql`DELETE FROM sessions WHERE org_id = ${orgId}`);
    await db.execute(sql`DELETE FROM org_audit_events WHERE org_id = ${orgId}`);
    await db.execute(sql`DELETE FROM org_invites WHERE org_id = ${orgId}`);
    await db.execute(sql`DELETE FROM org_memberships WHERE org_id = ${orgId}`);
    await db.execute(sql`DELETE FROM orgs WHERE id = ${orgId}`);
  }
  await db.execute(sql`
    DELETE FROM org_memberships WHERE user_id IN (
      SELECT id FROM users WHERE clerk_id LIKE ${PREFIX + "%"}
    )
  `);
  await db.execute(sql`
    DELETE FROM orgs WHERE created_by IN (
      SELECT id FROM users WHERE clerk_id LIKE ${PREFIX + "%"}
    ) OR name LIKE ${PREFIX + "%"}
  `);
  // Clear personals for prefix users
  await db.execute(sql`
    DELETE FROM org_memberships WHERE org_id IN (
      SELECT o.id FROM orgs o
      JOIN org_memberships m ON m.org_id = o.id
      JOIN users u ON u.id = m.user_id
      WHERE u.clerk_id LIKE ${PREFIX + "%"} AND o.kind = 'personal'
    )
  `);
  await db.execute(sql`
    DELETE FROM orgs WHERE id IN (
      SELECT o.id FROM orgs o
      WHERE o.kind = 'personal' AND o.created_by IN (
        SELECT id FROM users WHERE clerk_id LIKE ${PREFIX + "%"}
      )
    )
  `);
  await db.execute(sql`DELETE FROM users WHERE clerk_id LIKE ${PREFIX + "%"}`);
  console.log(`  cleaned ${PREFIX}`);
}

async function main() {
  if (process.env.ALLOW_DEV_AUTH !== "true") {
    console.error("ALLOW_DEV_AUTH must be true locally");
    process.exit(1);
  }

  const ownerClerk = `${PREFIX}-owner`;
  const teammateClerk = `${PREFIX}-teammate`;
  const memberClerk = `${PREFIX}-member`;
  const adminClerk = `${PREFIX}-admin`;
  let orgId: string | null = null;
  let sessionId: string | null = null;
  let teammateUserId: string | null = null;

  console.log(`\nE2E org-remove against ${BASE} — ${PREFIX}\n`);

  try {
    // Bootstrap users (Path B personal)
    for (const c of [ownerClerk, teammateClerk, memberClerk, adminClerk]) {
      const r = await api(c, "GET", "/api/me/workspaces");
      if (r.status !== 200) {
        fail(`bootstrap ${c}`, `${r.status} ${JSON.stringify(r.json)}`);
        throw new Error("bootstrap failed");
      }
    }
    pass("Bootstrap users via HTTP");

    // Create team
    const teamName = `${PREFIX}-team`;
    const created = await api(ownerClerk, "POST", "/api/orgs", {
      name: teamName,
    });
    if (created.status !== 201 || !created.json.org) {
      fail("Create team", `${created.status}`);
      throw new Error("create team failed");
    }
    orgId = (created.json.org as { id: string }).id;
    pass("Owner creates team org", orgId);

    // Invite teammate
    const invite = await api(ownerClerk, "POST", `/api/orgs/${orgId}/invites`, {
      email: `${teammateClerk}@e2e.local`,
    });
    if (invite.status !== 201) {
      fail("Invite teammate", `${invite.status} ${JSON.stringify(invite.json)}`);
      throw new Error("invite failed");
    }
    const token = (invite.json.invite as { token?: string })?.token;
    if (!token) {
      fail("Invite token", "missing");
      throw new Error("no token");
    }
    pass("Owner invites teammate");

    const accept = await api(teammateClerk, "POST", `/api/org-invites/${token}`);
    if (accept.status !== 200 && accept.status !== 201) {
      fail("Accept invite", `${accept.status} ${JSON.stringify(accept.json)}`);
      throw new Error("accept failed");
    }
    pass("Teammate accepts invite");

    // Ensure teammate active on team
    await api(teammateClerk, "POST", "/api/me/active-workspace", { orgId });
    await api(ownerClerk, "POST", "/api/me/active-workspace", { orgId });

    // Create session in team
    const sess = await api(ownerClerk, "POST", "/api/sessions", {
      title: `${PREFIX}-session`,
    });
    if (sess.status !== 201 && sess.status !== 200) {
      fail("Create session", `${sess.status} ${JSON.stringify(sess.json)}`);
      throw new Error("session failed");
    }
    sessionId =
      (sess.json.session as { id?: string })?.id ??
      (sess.json as { id?: string }).id ??
      null;
    if (!sessionId) {
      fail("Session id", JSON.stringify(sess.json));
      throw new Error("no session id");
    }
    pass("Owner creates session in team", sessionId);

    // Add teammate as co_pilot
    const add = await api(ownerClerk, "POST", `/api/sessions/${sessionId}/members`, {
      email: `${teammateClerk}@e2e.local`,
      role: "co_pilot",
    });
    if (add.status !== 200 && add.status !== 201) {
      fail("Add co_pilot", `${add.status} ${JSON.stringify(add.json)}`);
      throw new Error("add member failed");
    }
    pass("Add teammate as Co-Pilot");

    // Open mode
    const mode = await api(
      ownerClerk,
      "PATCH",
      `/api/sessions/${sessionId}/control-mode`,
      { mode: "open" }
    );
    if (mode.status !== 200) {
      fail("Set open mode", `${mode.status}`);
    } else pass("Control mode → open");

    const membersList = await api(ownerClerk, "GET", `/api/orgs/${orgId}/members`);
    const teammateRow = (
      membersList.json.members as Array<{ userId: string; email: string | null }>
    )?.find((m) => m.email === `${teammateClerk}@e2e.local`);
    teammateUserId = teammateRow?.userId ?? null;
    if (!teammateUserId) {
      fail("Resolve teammate userId", JSON.stringify(membersList.json));
      throw new Error("no teammate id");
    }

    const ctrlBefore = await api(
      ownerClerk,
      "GET",
      `/api/sessions/${sessionId}/control`
    );
    const controllerBefore = (
      ctrlBefore.json.controller as { userId?: string } | null
    )?.userId;

    // Teammate takes control (CAS against current controller)
    const take = await api(
      teammateClerk,
      "POST",
      `/api/sessions/${sessionId}/control/take`,
      { expectedControllerUserId: controllerBefore ?? null }
    );
    if (take.status !== 200) {
      fail("Teammate take control", `${take.status} ${JSON.stringify(take.json)}`);
    } else pass("Teammate takes control");

    const ctrlMid = await api(
      ownerClerk,
      "GET",
      `/api/sessions/${sessionId}/control`
    );
    const controllerId = (
      ctrlMid.json.controller as { userId?: string } | null
    )?.userId;
    if (controllerId !== teammateUserId) {
      fail(
        "Controller is teammate before remove",
        `got ${controllerId} expected ${teammateUserId}`
      );
    } else pass("Controller is teammate before remove");

    // Open two SSE clients
    const ownerEvents: SseEvent[] = [];
    const teammateEvents: SseEvent[] = [];
    const ac = new AbortController();
    await openSse(ownerClerk, sessionId, ownerEvents, ac.signal);
    await openSse(teammateClerk, sessionId, teammateEvents, ac.signal);
    pass("Two SSE clients ready");

    const t0 = Date.now();
    const del = await api(
      ownerClerk,
      "DELETE",
      `/api/orgs/${orgId}/members/${teammateUserId}`
    );
    if (del.status !== 200) {
      fail("DELETE member", `${del.status} ${JSON.stringify(del.json)}`);
    } else pass("DELETE member → 200");

    const access = await waitFor(
      teammateEvents,
      (e) => e.event === "access_revoked",
      1500
    );
    if (access) {
      pass(
        "Teammate SSE access_revoked ≤1.5s",
        `${access.at - t0}ms`
      );
    } else {
      fail(
        "Teammate SSE access_revoked ≤1.5s",
        `events=${teammateEvents.map((e) => e.event).join(",")}`
      );
    }

    const revoked = await waitFor(
      ownerEvents,
      (e) => {
        if (e.event !== "session_event") return false;
        try {
          const p = JSON.parse(e.data) as {
            event?: { eventType?: string; payload?: Record<string, unknown> };
          };
          return (
            p.event?.eventType === "control_revoked" &&
            p.event.payload?.reason === "removed_from_org" &&
            p.event.payload?.actor === "system"
          );
        } catch {
          return false;
        }
      },
      1500
    );
    if (revoked) {
      pass("Owner SSE control_revoked ≤1.5s", `${revoked.at - t0}ms`);
    } else {
      fail(
        "Owner SSE control_revoked ≤1.5s",
        `events=${ownerEvents.map((e) => e.event).join(",")}`
      );
    }

    ac.abort();

    // Resolve session owner (org owner = session owner)
    const ownerWs = await api(ownerClerk, "GET", "/api/me/workspaces");
    const ownerUserId = (
      (
        await api(ownerClerk, "GET", `/api/orgs/${orgId}/members`)
      ).json.members as Array<{ userId: string; isYou?: boolean }>
    )?.find((m) => m.isYou)?.userId;

    const ctrlAfter = await api(
      ownerClerk,
      "GET",
      `/api/sessions/${sessionId}/control`
    );
    const afterController = (
      ctrlAfter.json.controller as { userId?: string } | null
    )?.userId;
    if (afterController && ownerUserId && afterController === ownerUserId) {
      pass("Controller = session Owner after remove");
    } else {
      fail(
        "Controller = session Owner",
        `controller=${afterController} owner=${ownerUserId}`
      );
    }

    const teammateSession = await api(
      teammateClerk,
      "GET",
      `/api/sessions/${sessionId}`
    );
    if (teammateSession.status === 403 || teammateSession.status === 404) {
      pass("Teammate GET session → no access", `${teammateSession.status}`);
    } else {
      fail(
        "Teammate GET session → no access",
        `${teammateSession.status}`
      );
    }

    const tw = await api(teammateClerk, "GET", "/api/me/workspaces");
    const active = tw.json.activeOrgId as string | undefined;
    const list = (tw.json.workspaces as Array<{ orgId: string; kind: string }>) ?? [];
    const personal = list.find((w) => w.kind === "personal");
    const stillOnTeam = list.some((w) => w.orgId === orgId);
    if (personal && active === personal.orgId && !stillOnTeam) {
      pass("Teammate active = Personal; team gone");
    } else {
      fail(
        "Teammate workspaces after remove",
        `active=${active} personal=${personal?.orgId} stillOnTeam=${stillOnTeam}`
      );
    }

    const membersAfter = await api(
      ownerClerk,
      "GET",
      `/api/orgs/${orgId}/members`
    );
    const stillListed = (
      membersAfter.json.members as Array<{ userId: string }>
    )?.some((m) => m.userId === teammateUserId);
    if (!stillListed) pass("Members list no longer has teammate");
    else fail("Members list updated", "teammate still listed");

    // --- Rename / role / leave / transfer over HTTP ---
    // Re-invite member + admin for role tests on a fresh team would be heavy;
    // use remaining owner + create admin/member on this org.
    await api(ownerClerk, "POST", `/api/orgs/${orgId}/invites`, {
      email: `${memberClerk}@e2e.local`,
    });
    // Accept via token from list
    const invites = await api(ownerClerk, "GET", `/api/orgs/${orgId}/invites`);
    const invMember = (
      invites.json.invites as Array<{
        email: string;
        invitePath?: string;
        token?: string;
      }>
    )?.find((i) => i.email === `${memberClerk}@e2e.local`);
    // token only on create — create again for admin
    const invM = await api(ownerClerk, "POST", `/api/orgs/${orgId}/invites`, {
      email: `${memberClerk}@e2e.local`,
    });
    const tokM = (invM.json.invite as { token?: string })?.token;
    if (tokM) await api(memberClerk, "POST", `/api/org-invites/${tokM}`);
    const invA = await api(ownerClerk, "POST", `/api/orgs/${orgId}/invites`, {
      email: `${adminClerk}@e2e.local`,
    });
    const tokA = (invA.json.invite as { token?: string })?.token;
    if (tokA) await api(adminClerk, "POST", `/api/org-invites/${tokA}`);

    const mems = await api(ownerClerk, "GET", `/api/orgs/${orgId}/members`);
    const memberId = (
      mems.json.members as Array<{ userId: string; email: string | null }>
    )?.find((m) => m.email === `${memberClerk}@e2e.local`)?.userId;
    const adminId = (
      mems.json.members as Array<{ userId: string; email: string | null }>
    )?.find((m) => m.email === `${adminClerk}@e2e.local`)?.userId;

    if (memberId && adminId) {
      await api(ownerClerk, "PATCH", `/api/orgs/${orgId}/members/${adminId}`, {
        orgRole: "admin",
      });

      const rOwner = await api(ownerClerk, "PATCH", `/api/orgs/${orgId}`, {
        name: `${teamName}-r1`,
      });
      if (rOwner.status === 200) pass("Rename Owner → 200");
      else fail("Rename Owner", String(rOwner.status));

      const rAdmin = await api(adminClerk, "PATCH", `/api/orgs/${orgId}`, {
        name: `${teamName}-r2`,
      });
      if (rAdmin.status === 200) pass("Rename Admin → 200");
      else fail("Rename Admin", String(rAdmin.status));

      const rMem = await api(memberClerk, "PATCH", `/api/orgs/${orgId}`, {
        name: `${teamName}-r3`,
      });
      if (rMem.status === 403) pass("Rename Member → 403");
      else fail("Rename Member", String(rMem.status));

      const promote = await api(
        ownerClerk,
        "PATCH",
        `/api/orgs/${orgId}/members/${memberId}`,
        { orgRole: "admin" }
      );
      if (promote.status === 200) pass("Owner promote Member → Admin 200");
      else fail("Owner promote", String(promote.status));

      // demote back then admin tries promote
      await api(ownerClerk, "PATCH", `/api/orgs/${orgId}/members/${memberId}`, {
        orgRole: "member",
      });
      const adminPromote = await api(
        adminClerk,
        "PATCH",
        `/api/orgs/${orgId}/members/${memberId}`,
        { orgRole: "admin" }
      );
      if (adminPromote.status === 403)
        pass("Admin promote to Admin → 403");
      else fail("Admin promote", String(adminPromote.status));

      const leaveOwner = await api(ownerClerk, "POST", `/api/orgs/${orgId}/leave`);
      if (leaveOwner.status === 409) pass("Owner leave → 409");
      else fail("Owner leave", String(leaveOwner.status));

      const leaveMem = await api(memberClerk, "POST", `/api/orgs/${orgId}/leave`);
      if (leaveMem.status === 200) pass("Member leave → 200");
      else fail("Member leave", String(leaveMem.status));

      const transfer = await api(
        ownerClerk,
        "POST",
        `/api/orgs/${orgId}/transfer-ownership`,
        { userId: adminId, confirmName: `${teamName}-r2` }
      );
      if (transfer.status === 200) {
        const after = await api(adminClerk, "GET", `/api/orgs/${orgId}/members`);
        const prev = (
          after.json.members as Array<{ userId: string; orgRole: string }>
        )?.find((m) => m.userId === ownerUserId);
        if (prev?.orgRole === "admin")
          pass("Transfer 200; previous Owner → Admin");
        else
          fail(
            "Transfer roles",
            `prevRole=${prev?.orgRole} status=${transfer.status}`
          );
      } else {
        fail("Transfer", `${transfer.status} ${JSON.stringify(transfer.json)}`);
      }
    } else {
      fail("Role/leave fixtures", `member=${memberId} admin=${adminId}`);
    }
  } finally {
    try {
      await cleanup(orgId);
    } catch (e) {
      console.error("cleanup error", e);
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log("\n=== Results ===");
  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"}\t${r.name}${r.detail ? ` (${r.detail})` : ""}`);
  }
  console.log(
    `\n${results.length - failed.length}/${results.length} passed` +
      (failed.length ? `, ${failed.length} failed` : "")
  );
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
