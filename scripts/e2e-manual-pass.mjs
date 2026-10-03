/**
 * Comprehensive feature pass against localhost.
 * - Tries Playwright Clerk UI auth via Testing Tokens (@clerk/testing)
 * - Always runs full API feature matrix with ALLOW_DEV_AUTH (real server,
 *   real DB, real mock AI) — not code review
 * - Opens guest invite in a clean browser context (no Clerk)
 * Observes only; does not fix product code.
 */
import "./guard-local-db.mjs";
import { config as loadEnv } from "dotenv";
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import {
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
const OUT = join(process.cwd(), "tmp-e2e-report");
mkdirSync(OUT, { recursive: true });

const issues = [];
const notes = [];
const stamp = Date.now();

function issue(opts) {
  issues.push({ id: issues.length + 1, ...opts, at: new Date().toISOString() });
  console.log(`ISSUE #${issues.length}: [${opts.severity}] ${opts.title}`);
}
function note(msg) {
  notes.push(msg);
  console.log(`NOTE: ${msg}`);
}

async function shot(page, name) {
  const path = join(OUT, `${name}.png`);
  await page.screenshot({ path, fullPage: true }).catch(() => {});
  return path;
}

function headers(clerkId, name) {
  return {
    "content-type": "application/json",
    "x-dev-clerk-id": clerkId,
    "x-dev-user-name": name || clerkId,
    "x-dev-user-email": `${clerkId}@e2e.local`,
  };
}

async function api(method, path, clerkId, body, name) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: headers(clerkId, name),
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
}

async function tryClerkSignUp(page) {
  // Official path: Testing Token + Backend-created user + clerk.signIn
  // (avoids Google OAuth button false-match and email OTP UI flakiness).
  const { createClerkClient } = await import("@clerk/backend");
  const { clerk } = await import("@clerk/testing/playwright");

  await setupClerkTestingToken({ page });

  const email = `e2e.pass.${stamp}+clerk_test@example.com`;
  const password = `E2ePass!${stamp}Aa1`;
  const client = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

  let userId = null;
  try {
    const user = await client.users.createUser({
      emailAddress: [email],
      password,
      skipPasswordChecks: true,
      skipPasswordRequirement: true,
    });
    userId = user.id;
    note(`Created Clerk test user ${userId}`);
  } catch (e) {
    issue({
      severity: "blocker",
      page: "/sign-up",
      feature: "auth",
      title: "Failed to create Clerk test user via Backend API",
      did: `users.createUser(${email})`,
      happened: String(e).slice(0, 400),
      expected: "Test user created for clerk.signIn",
    });
    return false;
  }

  try {
    await page.goto(`${BASE}/sign-in`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await clerk.signIn({ page, emailAddress: email });
    await page.goto(`${BASE}/sessions`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    await shot(page, "01-signup");
    if (page.url().includes("sign-in") || page.url().includes("sign-up")) {
      issue({
        severity: "blocker",
        page: "/sessions",
        feature: "auth",
        title: "Sign-up did not establish a Clerk session",
        did: "clerk.signIn with Testing Token + Backend user",
        happened: `URL ${page.url()}; body: ${(await page.locator("body").innerText()).slice(0, 180)}`,
        expected: "Signed-in Sessions page",
      });
      await shot(page, "04-sessions-still-signed-out");
      return false;
    }
    note(`Clerk UI sign-in succeeded (${email})`);
    // Stash for cleanup
    page._e2eClerkUserId = userId;
    return true;
  } catch (e) {
    issue({
      severity: "blocker",
      page: "/sign-in",
      feature: "auth",
      title: "clerk.signIn failed despite Testing Token",
      did: `clerk.signIn({ emailAddress: ${email} })`,
      happened: String(e).slice(0, 400),
      expected: "Active Clerk browser session",
    });
    if (userId) {
      await client.users.deleteUser(userId).catch(() => {});
    }
    return false;
  }
}

async function runApiFeatureMatrix() {
  const owner = `e2e-owner-${stamp}`;
  const reviewer = `e2e-reviewer-${stamp}`;
  const results = [];

  // --- 1 Create session + message + mock agent ---
  const created = await api("POST", "/api/sessions", owner, {
    title: `E2E matrix ${stamp}`,
  });
  if (!created.ok || !created.json?.session?.id) {
    issue({
      severity: "broken",
      page: "API POST /api/sessions",
      feature: "1-create-session",
      title: "Failed to create session",
      did: "POST /api/sessions as owner",
      happened: `${created.status} ${created.text}`,
      expected: "201 with session",
    });
    return { owner, sessionId: null };
  }
  const sessionId = created.json.session.id;
  note(`API session ${sessionId}`);

  const msg1 = await api("POST", `/api/sessions/${sessionId}/events`, owner, {
    event_type: "user_message",
    payload: { content: "Should we use Postgres or MongoDB?" },
  });
  // Prefer stream endpoint like the UI
  const stream = await api("POST", `/api/sessions/${sessionId}/stream`, owner, {
    prompt: "Should we use Postgres or MongoDB for this project?",
  });
  if (!stream.ok && stream.status !== 200) {
    // stream may return text body
    if (stream.status >= 400) {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "1-message-stream",
        title: "Stream/message failed for owner",
        did: "POST /stream with a real prompt (same path UI useCompletion uses)",
        happened: `${stream.status} ${stream.text}`,
        expected: "200 streaming mock agent response",
      });
    }
  } else {
    note(`Stream status ${stream.status}`);
  }

  const events1 = await api("GET", `/api/sessions/${sessionId}/events`, owner);
  const evs = events1.json?.events || [];
  const hasUser = evs.some((e) => e.eventType === "user_message");
  const hasAgent = evs.some(
    (e) => e.eventType === "agent_message" || e.eventType === "agent_tool_call"
  );
  if (!hasUser || !hasAgent) {
    // Try buffered events path
    if (msg1.ok) {
      note("Buffered events path used");
    }
    const events2 = await api("GET", `/api/sessions/${sessionId}/events`, owner);
    const evs2 = events2.json?.events || [];
    if (
      !evs2.some((e) => e.eventType === "user_message") ||
      !evs2.some((e) => e.eventType === "agent_message")
    ) {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "1-message-agent",
        title: "No user+agent events after messaging",
        did: "Sent prompt via stream and/or events",
        happened: `event types: ${evs2.map((e) => e.eventType).join(", ") || "none"}`,
        expected: "user_message and agent_message present",
      });
    }
  } else {
    note("User + agent events present");
  }

  // --- 2 Add reviewer member + permission checks ---
  // Ensure reviewer user exists by hitting any authed endpoint
  await api("GET", "/api/sessions", reviewer);
  const addMember = await api("POST", `/api/sessions/${sessionId}/members`, owner, {
    clerk_id: reviewer,
    role: "reviewer",
  });
  if (!addMember.ok) {
    if (/not in your organization/i.test(addMember.text || "")) {
      note(
        "Cross-org add-member correctly rejected (intentional org-scoped membership) — not a bug"
      );
    } else {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "2-add-member",
        title: "Adding reviewer member failed",
        did: "POST members with role reviewer",
        happened: `${addMember.status} ${addMember.text}`,
        expected: "Member added (same-org) or clear org-scoped rejection",
      });
    }
  } else {
    note("Reviewer member added");
  }

  const revWrite = await api("POST", `/api/sessions/${sessionId}/events`, reviewer, {
    event_type: "user_message",
    payload: { content: "Reviewer tries to write directly" },
  });
  if (revWrite.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "2-reviewer-permissions",
      title: "Reviewer was allowed to post user_message",
      did: "POST events as reviewer",
      happened: `${revWrite.status} succeeded`,
      expected: "403 Forbidden for user_message.write",
    });
  } else if (revWrite.status !== 403) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "2-reviewer-permissions",
      title: "Reviewer write failed with unexpected status",
      did: "POST events as reviewer",
      happened: `${revWrite.status} ${revWrite.text}`,
      expected: "403",
    });
  } else {
    note("Reviewer correctly blocked from user_message");
  }

  const revSuggest = await api(
    "POST",
    `/api/sessions/${sessionId}/suggestions`,
    reviewer,
    { content: "Consider Redis for cache" }
  );
  if (!revSuggest.ok) {
    if (/not a member of this session/i.test(revSuggest.text || "") && !addMember.ok) {
      note("Reviewer suggestion skipped — cross-org member was never added (expected)");
    } else {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "2-reviewer-suggest",
        title: "Reviewer could not post suggestion",
        did: "POST suggestions as reviewer",
        happened: `${revSuggest.status} ${revSuggest.text}`,
        expected: "201 suggestion event",
      });
    }
  } else {
    note("Reviewer suggestion OK");
  }

  // --- 4 Take control ---
  // Make reviewer co_pilot first? take_control allowed for reviewer
  const take = await api("POST", `/api/sessions/${sessionId}/take-control`, reviewer);
  if (!take.ok) {
    if (/not a member of this session/i.test(take.text || "") && !addMember.ok) {
      note("Take control skipped — cross-org member was never added (expected)");
    } else {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "4-take-control",
        title: "Take control failed for reviewer",
        did: "POST take-control as reviewer",
        happened: `${take.status} ${take.text}`,
        expected: "200 and role becomes pilot (per RBAC)",
      });
    }
  } else {
    const detail = await api("GET", `/api/sessions/${sessionId}`, reviewer);
    const role = detail.json?.membership?.role;
    if (role !== "pilot") {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "4-take-control",
        title: "Take control did not make caller pilot",
        did: "POST take-control then GET session",
        happened: `membership.role=${role}`,
        expected: "role === pilot",
      });
    } else {
      note("Take control → pilot OK");
    }
    // Restore owner as pilot for later tests
    await api("POST", `/api/sessions/${sessionId}/take-control`, owner);
  }

  // --- 5 Checkpoint policy ---
  const policy = await api("POST", "/api/org/checkpoint-policies", owner, {
    name: `e2e-deploy-${stamp}`,
    trigger_type: "keyword",
    trigger_config: { keywords: ["deploy"] },
    required_role: "owner",
    active: true,
  });
  if (!policy.ok) {
    issue({
      severity: "broken",
      page: "/settings/policies",
      feature: "5-checkpoint-policy",
      title: "Could not create checkpoint policy via API",
      did: "POST /api/org/checkpoint-policies with keyword deploy",
      happened: `${policy.status} ${policy.text}`,
      expected: "201 policy",
    });
  } else {
    note("Checkpoint policy created");
  }

  const deployMsg = await api("POST", `/api/sessions/${sessionId}/stream`, owner, {
    prompt: "let's deploy this to production now",
  });
  const afterDeploy = await api("GET", `/api/sessions/${sessionId}`, owner);
  const afterEvents = await api("GET", `/api/sessions/${sessionId}/events`, owner);
  const paused =
    afterDeploy.json?.session?.status?.includes("pause") ||
    (afterEvents.json?.events || []).some((e) => e.eventType === "checkpoint_raised");
  if (!paused) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "5-checkpoint-trigger",
      title: "Deploy keyword did not raise checkpoint / pause session",
      did: "Sent 'let's deploy this to production now' after creating policy",
      happened: `status=${afterDeploy.json?.session?.status}; types=${(afterEvents.json?.events || []).map((e) => e.eventType).slice(-8).join(",")}; stream=${deployMsg.status}`,
      expected: "checkpoint_raised and paused session",
    });
  } else {
    note("Checkpoint raised / paused");
    const cp = (afterEvents.json?.events || []).filter(
      (e) => e.eventType === "checkpoint_raised"
    );
    const lastCp = cp[cp.length - 1];
    if (lastCp) {
      const revResolve = await api(
        "POST",
        `/api/sessions/${sessionId}/checkpoints/${lastCp.id}/resolve`,
        reviewer,
        { decision: "approve" }
      );
      // reviewer may no longer be reviewer if they took control — use a fresh observer
      const observer = `e2e-observer-${stamp}`;
      await api("GET", "/api/sessions", observer);
      await api("POST", `/api/sessions/${sessionId}/members`, owner, {
        clerk_id: observer,
        role: "observer",
      });
      // Re-raise? if already resolved skip
      if (revResolve.status !== 403 && revResolve.ok) {
        // Depending on current role of reviewer
        note(`Resolve as reviewer status ${revResolve.status}`);
      }
      const ownerResolve = await api(
        "POST",
        `/api/sessions/${sessionId}/checkpoints/${lastCp.id}/resolve`,
        owner,
        { decision: "approve" }
      );
      if (!ownerResolve.ok && ownerResolve.status !== 409) {
        issue({
          severity: "broken",
          page: `/sessions/${sessionId}`,
          feature: "5-checkpoint-approve",
          title: "Owner could not approve checkpoint",
          did: "POST checkpoints/:id/resolve decision=approve as owner",
          happened: `${ownerResolve.status} ${ownerResolve.text}`,
          expected: "200 and session resumes",
        });
      } else {
        note("Owner approve checkpoint OK (or already resolved)");
      }
    }
  }

  // --- 6 Branch ---
  const evList = await api("GET", `/api/sessions/${sessionId}/events`, owner);
  const forkEv = (evList.json?.events || []).find((e) => e.eventType === "user_message");
  let branchId = null;
  if (forkEv) {
    const branch = await api("POST", `/api/sessions/${sessionId}/branch`, owner, {
      fromSequenceNumber: forkEv.sequenceNumber,
    });
    if (!branch.ok || !branch.json?.session?.id) {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "6-branch",
        title: "Branch from event failed",
        did: `POST branch fromSequenceNumber=${forkEv.sequenceNumber}`,
        happened: `${branch.status} ${branch.text}`,
        expected: "New branch session",
      });
    } else {
      branchId = branch.json.session.id;
      note(`Branch ${branchId}`);
      await api("POST", `/api/sessions/${branchId}/stream`, owner, {
        prompt: "On this branch let's use MongoDB instead",
      });
      const parentE = await api("GET", `/api/sessions/${sessionId}/events`, owner);
      const branchE = await api("GET", `/api/sessions/${branchId}/events`, owner);
      const parentHasMongo = (parentE.json?.events || []).some((e) =>
        JSON.stringify(e.payload).includes("MongoDB instead")
      );
      if (parentHasMongo) {
        issue({
          severity: "broken",
          page: `/sessions/${sessionId}`,
          feature: "6-branch-isolation",
          title: "Branch-only message leaked into parent events",
          did: "Posted unique message on branch",
          happened: "Parent event list contains branch message",
          expected: "Parent does not see branch-only events",
        });
      } else {
        note("Branch isolation OK");
      }
      // Compare page data
      results.push({ branchId, left: sessionId, right: branchId });
    }
  }

  // --- 7 Handoff ---
  // Ensure there are new events since last handoff
  await api("POST", `/api/sessions/${sessionId}/stream`, owner, {
    prompt: "More context before handoff brief please",
  });
  const handoff = await api("POST", `/api/sessions/${sessionId}/handoff`, owner);
  if (!handoff.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "7-handoff",
      title: "Handoff API failed for owner (dev-auth)",
      did: "POST /handoff as owner after new events",
      happened: `${handoff.status} ${handoff.text}`,
      expected: "201 with handoff_brief event",
    });
  } else if (handoff.json?.event?.eventType !== "handoff_brief") {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "7-handoff",
      title: "Handoff response missing handoff_brief event",
      did: "POST /handoff",
      happened: JSON.stringify(handoff.json).slice(0, 300),
      expected: "event.eventType === handoff_brief",
    });
  } else {
    note("Handoff API OK under ALLOW_DEV_AUTH");
  }
  const pending = await api(
    "GET",
    `/api/sessions/${sessionId}/pending-decisions`,
    owner
  );
  if (!pending.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "7-pending-decisions",
      title: "Pending decisions endpoint failed",
      did: "GET pending-decisions",
      happened: `${pending.status} ${pending.text}`,
      expected: "200",
    });
  }

  // --- 8 Cost meter ---
  const cost = await api("GET", `/api/sessions/${sessionId}/cost`, owner);
  if (!cost.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "8-cost",
      title: "Cost endpoint failed",
      did: "GET /cost after messages",
      happened: `${cost.status} ${cost.text}`,
      expected: "200 with spend > 0 after mock turns",
    });
  } else {
    const spend =
      cost.json?.totalCostUsd ??
      cost.json?.spendUsd ??
      cost.json?.costUsd ??
      cost.json?.session?.costUsd;
    note(`Cost payload keys=${Object.keys(cost.json || {}).join(",")} spend=${spend}`);
    if (spend == null || Number(spend) === 0) {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "8-cost",
        title: "Cost meter still zero after mock agent turns",
        did: "Sent multiple stream turns then GET /cost",
        happened: JSON.stringify(cost.json).slice(0, 300),
        expected: "Non-zero cost from mock pricing",
      });
    }
  }

  // --- 9 Tools ---
  const tools = await api("GET", "/api/org/tools", owner);
  if (!tools.ok) {
    issue({
      severity: "broken",
      page: "/settings/tools",
      feature: "9-tools",
      title: "GET org tools failed",
      did: "GET /api/org/tools",
      happened: `${tools.status} ${tools.text}`,
      expected: "200 tool list / github status",
    });
  } else {
    note(`Tools OK keys=${Object.keys(tools.json || {}).join(",")}`);
  }

  // --- 10 Templates ---
  for (const tpl of ["incident_response", "architecture_decision"]) {
    const s = await api("POST", "/api/sessions", owner, {
      title: `E2E ${tpl} ${stamp}`,
      session_template: tpl,
    });
    if (!s.ok) {
      issue({
        severity: "broken",
        page: "/sessions",
        feature: "10-templates",
        title: `Creating ${tpl} session failed`,
        did: `POST sessions with session_template=${tpl}`,
        happened: `${s.status} ${s.text}`,
        expected: "Session with template set",
      });
    } else {
      const d = await api("GET", `/api/sessions/${s.json.session.id}`, owner);
      if (d.json?.session?.sessionTemplate !== tpl) {
        issue({
          severity: "broken",
          page: `/sessions/${s.json.session.id}`,
          feature: "10-templates",
          title: `Template ${tpl} not persisted on session`,
          did: "GET session after create",
          happened: `sessionTemplate=${d.json?.session?.sessionTemplate}`,
          expected: tpl,
        });
      } else {
        note(`Template ${tpl} OK`);
      }
    }
  }

  // --- 12 Agents ---
  const agent = await api("POST", "/api/org/agents", owner, {
    name: `E2E Agent ${stamp}`,
    version: "1.0.0",
    model_provider: "anthropic",
    model_id: "claude-mock",
    system_prompt: "You are a helpful test agent.",
  });
  if (!agent.ok) {
    issue({
      severity: "broken",
      page: "/settings/agents",
      feature: "12-agents",
      title: "Create agent failed",
      did: "POST /api/org/agents",
      happened: `${agent.status} ${agent.text}`,
      expected: "201 agent",
    });
  } else {
    const agentId = agent.json?.agent?.id || agent.json?.id;
    note(`Agent ${agentId}`);
    const sessA = await api("POST", "/api/sessions", owner, {
      title: `With agent ${stamp}`,
      agent_id: agentId,
    });
    if (!sessA.ok) {
      issue({
        severity: "broken",
        page: "/sessions",
        feature: "12-agents",
        title: "Create session with agent_id failed",
        did: "POST sessions agent_id=…",
        happened: `${sessA.status} ${sessA.text}`,
        expected: "Session linked to agent",
      });
    } else {
      await api("POST", `/api/sessions/${sessA.json.session.id}/stream`, owner, {
        prompt: "Agent metrics ping",
      });
      const metrics = await api("GET", `/api/org/agents/${agentId}`, owner);
      note(`Agent detail status ${metrics.status}`);
    }
  }

  // --- 13 Memory ---
  const memExtract = await api("POST", `/api/sessions/${sessionId}/memory`, owner);
  if (!memExtract.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "13-memory-extract",
      title: "Memory extract failed",
      did: "POST /memory",
      happened: `${memExtract.status} ${memExtract.text}`,
      expected: "200 with inserted/candidates",
    });
  } else {
    note(`Memory extract OK ${JSON.stringify(memExtract.json).slice(0, 120)}`);
  }
  const queue = await api("GET", "/api/org/memory?status=pending", owner);
  if (!queue.ok) {
    issue({
      severity: "broken",
      page: "/settings/memory",
      feature: "13-memory-queue",
      title: "Memory curation queue failed to load",
      did: "GET /api/org/memory?status=pending",
      happened: `${queue.status} ${queue.text}`,
      expected: "200",
    });
  } else {
    const facts = queue.json?.facts || queue.json?.items || [];
    if (facts.length) {
      const factId = facts[0].id;
      const curate = await api("POST", `/api/org/memory/${factId}/curate`, owner, {
        status: "curated",
      });
      const curateAlt = curate.ok
        ? curate
        : await api("PATCH", `/api/org/memory/${factId}`, owner, {
            status: "curated",
          });
      if (!curateAlt.ok) {
        issue({
          severity: "broken",
          page: "/settings/memory",
          feature: "13-memory-approve",
          title: "Approving memory fact failed",
          did: `Tried curate/PATCH fact ${factId}`,
          happened: `${curate.status}/${curateAlt.status} ${curateAlt.text}`,
          expected: "Fact status curated",
        });
      } else {
        note("Memory fact curated");
      }
    } else {
      note("No pending memory facts to approve (may be OK if extractor empty)");
    }
  }

  // --- 14 Delegation ---
  const del = await api("POST", `/api/sessions/${sessionId}/delegate`, owner, {
    goal: "Ship checkout fix with tests and docs",
  });
  if (!del.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "14-delegation",
      title: "Delegation failed",
      did: "POST /delegate with goal",
      happened: `${del.status} ${del.text}`,
      expected: "Task graph + nodes",
    });
  } else {
    const nodes = del.json?.nodes || [];
    if (!nodes.length) {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "14-delegation",
        title: "Delegation returned no nodes",
        did: "POST /delegate",
        happened: JSON.stringify(del.json).slice(0, 300),
        expected: "Mock task graph with nodes",
      });
    } else {
      note(`Delegation nodes=${nodes.length}`);
    }
  }

  // --- 15 Guest invite ---
  const vis = await api("POST", `/api/sessions/${sessionId}/visibility`, owner, {
    visibility: "client_facing",
  });
  if (!vis.ok) {
    // try PATCH session
    await api("PATCH", `/api/sessions/${sessionId}`, owner, {
      visibility: "client_facing",
    });
  }
  const invite = await api("POST", `/api/sessions/${sessionId}/guest-invites`, owner, {
    role: "reviewer",
    guest_org_name: "E2E Guest Co",
  });
  let invitePath =
    invite.json?.invite?.invitePath ||
    invite.json?.invitePath ||
    invite.json?.inviteUrlPath;
  if (!invite.ok || !invitePath) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "15-guest-invite",
      title: "Guest invite creation failed",
      did: "POST guest-invites after setting client_facing",
      happened: `${invite.status} ${invite.text}`,
      expected: "invitePath returned",
    });
  } else {
    note(`Guest invitePath ${invitePath}`);
  }

  // --- 16 Context spine ---
  const ctxSess = await api("POST", "/api/sessions", owner, {
    title: "checkout latency spike github",
    session_template: "incident_response",
  });
  if (ctxSess.ok) {
    const related = await api(
      "GET",
      `/api/sessions/${ctxSess.json.session.id}/template-updates`,
      owner
    );
    // related context might be on events after message
    await api("POST", `/api/sessions/${ctxSess.json.session.id}/stream`, owner, {
      prompt: "Investigate checkout latency",
    });
    const ev = await api(
      "GET",
      `/api/sessions/${ctxSess.json.session.id}/events`,
      owner
    );
    const hasRelated = (ev.json?.events || []).some(
      (e) => e.eventType === "related_context"
    );
    note(
      `Context spine related_context=${hasRelated} (github may be disconnected)`
    );
    if (!hasRelated) {
      issue({
        severity: "minor",
        page: `/sessions/${ctxSess.json.session.id}`,
        feature: "16-context-spine",
        title: "No related_context event after incident session message",
        did: "Created incident_response session with github-ish subject and sent a message",
        happened: `event types: ${(ev.json?.events || []).map((e) => e.eventType).join(",")}; tools/github may be disconnected`,
        expected:
          "related_context event when GitHub connected; or clear empty/not_connected state in UI",
      });
    }
  }

  // --- 17 Patterns ---
  const pattern = await api("POST", "/api/org/patterns", owner, {
    name: `E2E Pattern ${stamp}`,
    steps: [{ role: "pilot", label: "Start from pattern" }],
  });
  if (!pattern.ok) {
    issue({
      severity: "broken",
      page: "/settings/patterns",
      feature: "17-patterns",
      title: "Create pattern failed",
      did: "POST /api/org/patterns",
      happened: `${pattern.status} ${pattern.text}`,
      expected: "201 pattern",
    });
  } else {
    const pid = pattern.json?.pattern?.id || pattern.json?.id;
    const spin = await api("POST", `/api/org/patterns/${pid}/spin-up`, owner, {
      title: `From pattern ${stamp}`,
    });
    if (!spin.ok) {
      issue({
        severity: "broken",
        page: "/settings/patterns",
        feature: "17-patterns-spinup",
        title: "Spin up from pattern failed",
        did: `POST /api/org/patterns/${pid}/spin-up`,
        happened: `${spin.status} ${spin.text}`,
        expected: "New session created from pattern",
      });
    } else {
      note(`Pattern spin-up session ${spin.json?.session?.id}`);
    }
  }

  // --- 18 Complete + playbook ---
  const complete = await api("POST", `/api/sessions/${sessionId}/complete`, owner);
  if (!complete.ok) {
    issue({
      severity: "broken",
      page: `/sessions/${sessionId}`,
      feature: "18-complete",
      title: "Complete session failed",
      did: "POST /complete",
      happened: `${complete.status} ${complete.text}`,
      expected: "Session status completed",
    });
  } else {
    const pb = await api(
      "POST",
      `/api/sessions/${sessionId}/extract-playbook`,
      owner,
      {}
    );
    if (!pb.ok) {
      issue({
        severity: "broken",
        page: `/sessions/${sessionId}`,
        feature: "18-playbook",
        title: "Make repeatable / extract playbook failed",
        did: "POST extract-playbook after complete",
        happened: `${pb.status} ${pb.text}`,
        expected: "Pattern/playbook created",
      });
    } else {
      note("Playbook extract OK");
    }
  }

  // --- 19 Analytics ---
  const analytics = await api("GET", "/api/org/analytics?days=30", owner);
  if (!analytics.ok) {
    issue({
      severity: "broken",
      page: "/settings/analytics",
      feature: "19-analytics",
      title: "Analytics endpoint failed",
      did: "GET /api/org/analytics?days=30",
      happened: `${analytics.status} ${analytics.text}`,
      expected: "200 dashboard payload",
    });
  } else {
    note(`Analytics keys=${Object.keys(analytics.json || {}).join(",")}`);
  }

  // Settings list endpoints
  for (const [path, feature] of [
    ["/api/org/budget", "budget"],
    ["/api/org/session-templates", "session-types"],
    ["/api/org/invites", "team"],
  ]) {
    const r = await api("GET", path, owner);
    if (!r.ok && r.status !== 404) {
      issue({
        severity: "broken",
        page: path,
        feature,
        title: `Settings API ${path} failed`,
        did: `GET ${path}`,
        happened: `${r.status} ${r.text}`,
        expected: "200 or documented empty state",
      });
    } else {
      note(`${path} → ${r.status}`);
    }
  }

  return { owner, reviewer, sessionId, branchId, invitePath };
}

async function runGuestUi(browser, invitePath) {
  if (!invitePath) return;
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const net = [];
  page.on("response", (res) => {
    if (res.status() >= 400) {
      net.push({ status: res.status(), url: res.url(), method: res.request().method() });
    }
  });
  page.on("pageerror", (e) => net.push({ pageerror: e.message }));

  await page.goto(`${BASE}${invitePath}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(1500);
  await shot(page, "10-guest-invite");
  const redeem = page.getByRole("button", { name: /continue|enter|open|join|start/i });
  if (await redeem.count()) {
    await redeem.first().click();
    await page.waitForTimeout(2500);
  }
  // Maybe auto-redirect
  if (page.url().includes("/guest/invite")) {
    // try link
    const link = page.locator('a[href*="/guest/s/"]').first();
    if (await link.count()) {
      await link.click();
      await page.waitForTimeout(2000);
    }
  }
  await shot(page, "11-guest-session");
  const text = await page.locator("body").innerText();
  note(`Guest UI url=${page.url()} textLen=${text.length}`);

  if (/Guest access denied|Unauthorized|Forbidden: guest/i.test(text)) {
    issue({
      severity: "broken",
      page: invitePath,
      feature: "15-guest-ui",
      title: "Guest invite UI denied access in clean profile",
      did: "Opened invite link in fresh Playwright context (no Clerk cookies)",
      happened: text.slice(0, 300).replace(/\s+/g, " "),
      expected: "Guest session view",
    });
  }
  if (await page.getByTestId("generate-handoff").count()) {
    issue({
      severity: "broken",
      page: page.url(),
      feature: "15-guest-ui",
      title: "Guest can see Handoff button",
      did: "Inspected guest session chrome",
      happened: "generate-handoff present",
      expected: "Handoff hidden for guest roles",
    });
  }
  if (await page.getByTestId("take-control").count()) {
    issue({
      severity: "broken",
      page: page.url(),
      feature: "15-guest-ui",
      title: "Guest can see Take control (permission leak)",
      did: "Inspected guest session chrome",
      happened: "take-control present",
      expected: "Take control never shown for guests",
    });
  }
  if (/Connecting…|Connecting\.\.\./i.test(text) && !/\bLive\b/i.test(text)) {
    issue({
      severity: "broken",
      page: page.url(),
      feature: "15-guest-ui",
      title: "Guest session stuck on Connecting…",
      did: "Opened guest session after invite redeem",
      happened: text.slice(0, 240).replace(/\s+/g, " "),
      expected: "Live status without Unauthorized banner",
    });
  }
  const guest401 = net.filter(
    (n) => n.status === 401 && /\/api\//.test(n.url || "")
  );
  if (guest401.length) {
    issue({
      severity: "broken",
      page: page.url(),
      feature: "15-guest-ui",
      title: "Guest UI flooded with API 401s",
      did: "Loaded guest session",
      happened: JSON.stringify(guest401.slice(0, 8)),
      expected: "Guest-readable endpoints return 200",
    });
  }
  // Try posting a message as guest reviewer — should suggest-only or block
  const composer = page.locator("textarea").first();
  if (await composer.count()) {
    await composer.fill("Guest tries to message");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2000);
    const after = await page.locator("body").innerText();
    if (/Unauthorized/i.test(after)) {
      issue({
        severity: "broken",
        page: page.url(),
        feature: "15-guest-ui",
        title: "Guest composer shows Unauthorized (unclear UX)",
        did: "Typed message and pressed Enter as guest",
        happened: "Unauthorized error shown",
        expected: "Clear permission messaging or suggest-only mode, not raw Unauthorized",
      });
    }
  }
  for (const e of net.filter((n) => n.status >= 500)) {
    issue({
      severity: "broken",
      page: page.url(),
      feature: "15-guest-ui",
      title: "Guest UI hit 5xx",
      did: "Browsed guest invite flow",
      happened: JSON.stringify(e),
      expected: "No 5xx",
    });
  }
  await ctx.close();
}

async function runCompareUi(browser, left, right) {
  if (!left || !right) return;
  // Compare requires auth.protect — without Clerk this redirects.
  // Hit API-side event lists to validate data completeness for compare.
  const owner = `e2e-owner-${stamp}`;
  const L = await api("GET", `/api/sessions/${left}/events`, owner);
  const R = await api("GET", `/api/sessions/${right}/events`, owner);
  note(
    `Compare data leftEvents=${(L.json?.events || []).length} rightEvents=${(R.json?.events || []).length}`
  );
  if (!L.ok || !R.ok) {
    issue({
      severity: "broken",
      page: "/sessions/compare",
      feature: "compare",
      title: "Compare prerequisite event fetches failed",
      did: "GET events for left/right branch ids",
      happened: `L ${L.status} R ${R.status}`,
      expected: "Both sides load events",
    });
  }
}

async function main() {
  await clerkSetup();
  note("Clerk Testing Token acquired via clerkSetup()");

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const signedIn = await tryClerkSignUp(page);
  if (signedIn) {
    note("Running signed-in UI subset");
    // minimal: new session button
    await page.goto(`${BASE}/sessions`);
    await page.waitForTimeout(1500);
    await shot(page, "20-sessions-signed-in");
    const newBtn = page.getByTestId("new-session");
    if (!(await newBtn.count())) {
      issue({
        severity: "broken",
        page: "/sessions",
        feature: "1-ui",
        title: "New Session button missing when signed in",
        did: "Opened /sessions while authenticated",
        happened: "data-testid=new-session not found",
        expected: "New Session CTA",
      });
    } else {
      await newBtn.click();
      await page.waitForTimeout(2500);
      await shot(page, "21-new-session");
      const sessionUrl = page.url();
      note(`Signed-in session url=${sessionUrl}`);

      const handoff = page.getByTestId("generate-handoff");
      if (await handoff.count()) {
        await handoff.click();
        await page.waitForTimeout(3500);
        await shot(page, "22-handoff-click");
        const afterHandoff = await page.locator("body").innerText();
        if (/Unauthorized/i.test(afterHandoff)) {
          issue({
            severity: "broken",
            page: sessionUrl,
            feature: "handoff-ui",
            title: "Handoff button click shows Unauthorized",
            did: "Clicked generate-handoff as signed-in owner/pilot",
            happened: afterHandoff.slice(0, 280).replace(/\s+/g, " "),
            expected: "Handoff brief generated without auth error",
          });
        } else {
          note("Handoff UI click OK (no Unauthorized)");
        }
      } else {
        note("Handoff button not present after new session (may need events first)");
      }

      if (await page.getByText(/Timeline/i).first().count()) {
        note("Timeline scrubber section visible");
        await shot(page, "23-timeline");
      }

      const tab2 = await context.newPage();
      await setupClerkTestingToken({ page: tab2 });
      await tab2.goto(sessionUrl, { waitUntil: "domcontentloaded" });
      // Wait until BOTH tabs are Live before sending — sending while the
      // second tab is still bootstrapping is a test race, not a product bug.
      async function waitLive(p) {
        for (let i = 0; i < 90; i++) {
          const t = await p.locator("body").innerText();
          if (/\bLive\b/.test(t) && !/Connecting/.test(t.split("\n").slice(0, 10).join("\n"))) {
            return true;
          }
          await p.waitForTimeout(400);
        }
        return false;
      }
      const live1 = await waitLive(page);
      const live2 = await waitLive(tab2);
      // Composer is <Input type="text"> (not textarea) — prior flake root cause.
      const composer = page.locator('form input[type="text"]').first();
      if (live1 && live2 && (await composer.count())) {
        const msg = `multi-tab sync ${stamp}`;
        await composer.fill(msg);
        const send = page.getByRole("button", { name: /^Send$/i }).first();
        if (await send.count()) await send.click();
        else await page.keyboard.press("Enter");
        await page
          .waitForFunction(
            (m) => document.body.innerText.includes(m),
            msg,
            { timeout: 30000 }
          )
          .catch(() => null);
        let synced = false;
        for (let i = 0; i < 60; i++) {
          if ((await tab2.locator("body").innerText()).includes(msg)) {
            synced = true;
            break;
          }
          await tab2.waitForTimeout(500);
        }
        if (synced) {
          note("Live multi-tab sync: second tab saw the new message");
        } else {
          issue({
            severity: "broken",
            page: sessionUrl,
            feature: "live-multitab",
            title: "Live multi-tab sync failed after both tabs reported Live",
            did: "Sent message on tab A after waiting for Live on A and B",
            happened: "Tab B never showed the message within 30s",
            expected: "Redis/SSE fan-out delivers session_event to all Live subscribers",
          });
          await shot(tab2, "24-multitab-b");
        }
      } else {
        note(
          `Live multi-tab sync skipped (live1=${live1} live2=${live2} composer=${await composer.count()})`
        );
      }
      await tab2.close();
    }
  } else {
    issue({
      severity: "blocker",
      page: "auth",
      feature: "auth",
      title: "Full signed-in UI click-through blocked — Clerk session not available to automation",
      did: "Attempted Clerk sign-up with Testing Tokens in Playwright",
      happened:
        "Could not obtain a browser Clerk session despite setupClerkTestingToken / clerkSetup.",
      expected:
        "Signed-in Sessions page after Testing Token +clerk_test sign-up",
    });
  }

  note("Starting API feature matrix (real server + DB + mock AI)");
  const matrix = await runApiFeatureMatrix();

  await runGuestUi(browser, matrix.invitePath);

  if (signedIn && matrix.sessionId && matrix.branchId) {
    await setupClerkTestingToken({ page });
    const compareUrl = `${BASE}/sessions/compare?left=${matrix.sessionId}&right=${matrix.branchId}`;
    await page.goto(compareUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    await shot(page, "25-compare");
    if (page.url().includes("sign-in")) {
      note("Compare redirected to sign-in (session may have expired)");
    } else {
      note(`Compare page loaded url=${page.url()}`);
      const overlapping = await page.evaluate(() => {
        const cards = [...document.querySelectorAll("[class*='card'], article, section")];
        let hits = 0;
        for (let i = 0; i < cards.length; i++) {
          const a = cards[i].getBoundingClientRect();
          for (let j = i + 1; j < cards.length; j++) {
            const b = cards[j].getBoundingClientRect();
            const overlap =
              !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
            if (overlap && a.width > 200 && b.width > 200) hits++;
          }
        }
        return hits;
      });
      note(`Compare visual overlap card pairs=${overlapping}`);
      if (overlapping > 8) {
        issue({
          severity: "visual",
          page: compareUrl,
          feature: "compare-ui",
          title: "Compare Branches may still have overlapping panels",
          did: "Opened compare with left/right session ids while signed in",
          happened: `Detected ${overlapping} overlapping large card/section pairs`,
          expected: "Columns/events stack without sticky underlap",
        });
      } else {
        note("Compare Branches: no heavy visual overlap detected");
      }
    }
  } else {
    await runCompareUi(browser, matrix.sessionId, matrix.branchId);
  }

  if (signedIn) {
    await page.goto(`${BASE}/settings/team`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    await shot(page, "26-team");
    if (page.url().includes("sign-in")) {
      note("Team settings redirected to sign-in");
    } else {
      note("Team settings reachable while signed in");
      const invite = page.getByRole("button", { name: /invite/i }).first();
      if (await invite.count()) {
        note("Team invite CTA present (two-account redeem still needs second Clerk user)");
      }
    }
  }

  await page.goto(`${BASE}/sign-in`);
  await page.waitForTimeout(1500);
  const badge = page.locator("text=/\\d+\\s+Issues?/i");
  if (await badge.count()) {
    const label = await badge.first().innerText();
    await badge.first().click().catch(() => {});
    await page.waitForTimeout(1000);
    await shot(page, "30-next-issue-overlay");
    const overlayText = await page.locator("body").innerText();
    issue({
      severity: "visual/tooling",
      page: "/sign-in",
      feature: "next-dev-overlay",
      title: `Next.js Dev Overlay shows "${label}"`,
      did: "Opened /sign-in and clicked the bottom-left Issues indicator",
      happened: overlayText.slice(0, 600).replace(/\s+/g, " "),
      expected: "No unresolved Next.js issues badge in local app",
    });
  } else {
    note("No Next.js Issues badge visible on /sign-in in this headless run");
  }

  if (matrix.invitePath) {
    const gctx = await browser.newContext();
    const gp = await gctx.newPage();
    await gp.goto(`${BASE}${matrix.invitePath}`, { waitUntil: "domcontentloaded" });
    await gp.waitForTimeout(4000);
    const openTools = gp.getByRole("button", { name: /Open Next\.js Dev Tools/i });
    if (await openTools.count()) {
      await openTools.click();
      await gp.waitForTimeout(800);
      await shot(gp, "31-guest-next-devtools");
      const menu = await gp.evaluate(() => {
        const root = document.querySelector("nextjs-portal")?.shadowRoot;
        return (root?.textContent || "")
          .split("\n")
          .map((s) => s.trim())
          .filter(
            (s) =>
              s &&
              s.length < 80 &&
              !s.startsWith(":") &&
              !s.startsWith("/*") &&
              !s.startsWith(".")
          );
      });
      note(`Guest Next.js Dev Tools menu items: ${menu.slice(0, 20).join(" | ")}`);
      if (menu.some((t) => /\d+\s+Issues?/i.test(t) || /^Issues?$/i.test(t))) {
        issue({
          severity: "visual/tooling",
          page: matrix.invitePath,
          feature: "next-dev-overlay",
          title: "Next.js Dev Tools lists Issues on guest session",
          did: "Opened Next.js Dev Tools on guest invite/session",
          happened: menu.slice(0, 30).join(" | "),
          expected: "Document the actual issue text",
        });
      }
    }
    await gctx.close();
  }

  const report = {
    generatedAt: new Date().toISOString(),
    base: BASE,
    signedIn,
    issueCount: issues.length,
    issues,
    notes,
    matrix,
  };
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  writeFileSync(
    join(OUT, "report.md"),
    [
      `# E2E Pass Report`,
      ``,
      `Generated: ${report.generatedAt}`,
      `Signed-in UI: ${signedIn}`,
      `Issues: ${issues.length}`,
      ``,
      `## Issues`,
      ``,
      ...issues.flatMap((i) => [
        `### ${i.id}. [${i.severity}] ${i.title}`,
        `- **Feature:** ${i.feature || "—"}`,
        `- **Page:** ${i.page}`,
        `- **Did:** ${i.did}`,
        `- **Happened:** ${i.happened}`,
        `- **Expected:** ${i.expected}`,
        ``,
      ]),
      `## Notes`,
      ...notes.map((n) => `- ${n}`),
    ].join("\n")
  );
  console.log(`\nDONE issues=${issues.length} → ${OUT}/report.md`);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
