/**
 * Security + smoke checks for external collaborators / org invites / session types.
 * Run: npx tsx -r ./scripts/shim-server-only.cjs scripts/verify-invites-and-types.ts
 */
import "./guard-local-db.mjs";
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { eq } from "drizzle-orm";

async function main() {
  const { db } = await import("../src/db");
  const { users, sessions, sessionMembers, orgs } = await import(
    "../src/db/schema"
  );
  const {
    createCollaboratorInvite,
    acceptCollaboratorInvite,
  } = await import("../src/lib/collaborator-invites");
  const { createOrgInvite, acceptOrgInvite } = await import(
    "../src/lib/org/org-invites"
  );
  const { requireSessionAccess } = await import("../src/lib/sessions/sessions");
  const { AuthError } = await import("../src/lib/auth-error");
  const {
    createOrgSessionTemplate,
    getOrgSessionTemplate,
    seedCustomTemplateStateEvent,
  } = await import("../src/lib/org-session-templates");
  const { listSessionTemplates, templateUsesRelatedContext } = await import(
    "../src/lib/sessions/session-templates"
  );

  const builtins = listSessionTemplates();
  if (builtins.length < 9) {
    throw new Error(`Expected ≥9 builtins, got ${builtins.length}`);
  }
  if (!templateUsesRelatedContext("incident_response")) {
    throw new Error("incident_response should use related context");
  }
  if (templateUsesRelatedContext("bug_triage")) {
    throw new Error("bug_triage should NOT use related context");
  }
  console.log("builtins + relatedContext flags — ok");

  // Host + freelancer users
  let [host] = await db
    .select()
    .from(users)
    .where(eq(users.email, "aadityashukla149@gmail.com"))
    .limit(1);
  if (!host?.orgId) {
    const [any] = await db
      .select()
      .from(users)
      .where(eq(users.clerkId, "verify_host_collab"))
      .limit(1);
    if (!any) {
      const [org] = await db
        .insert(orgs)
        .values({ name: "Verify Host Org" })
        .returning();
      const [created] = await db
        .insert(users)
        .values({
          clerkId: "verify_host_collab",
          orgId: org.id,
          email: "verify-host-collab@example.com",
          name: "Host",
        })
        .returning();
      host = created;
    } else {
      host = any;
    }
  }

  let [freelancer] = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, "verify_freelancer_collab"))
    .limit(1);
  if (!freelancer) {
    const [forg] = await db
      .insert(orgs)
      .values({ name: "Freelancer Solo Org" })
      .returning();
    const [created] = await db
      .insert(users)
      .values({
        clerkId: "verify_freelancer_collab",
        orgId: forg.id,
        email: "freelancer-verify@example.com",
        name: "Freelancer",
      })
      .returning();
    freelancer = created;
  }

  // Ensure freelancer stays on their own org
  const freelancerOrgBefore = freelancer.orgId;

  const [session] = await db
    .insert(sessions)
    .values({
      orgId: host.orgId!,
      title: "Collab verify session",
      status: "active",
      visibility: "internal_only",
      createdBy: host.id,
    })
    .returning();

  await db.insert(sessionMembers).values({
    sessionId: session.id,
    userId: host.id,
    role: "owner",
  });

  // Other host session freelancer must NOT access
  const [other] = await db
    .insert(sessions)
    .values({
      orgId: host.orgId!,
      title: "Other session",
      status: "active",
      visibility: "client_facing",
      createdBy: host.id,
    })
    .returning();
  await db.insert(sessionMembers).values({
    sessionId: other.id,
    userId: host.id,
    role: "owner",
  });

  const { invite, token } = await createCollaboratorInvite({
    sessionId: session.id,
    orgId: host.orgId!,
    createdBy: host.id,
    email: freelancer.email!,
    role: "reviewer",
    externalOrgName: "Acme Freelance",
  });
  console.log("collaborator invite created", invite.id);

  // Session should now be client_facing
  const [afterInvite] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, session.id))
    .limit(1);
  if (afterInvite.visibility !== "client_facing") {
    throw new Error("Invite should flip visibility to client_facing");
  }

  await acceptCollaboratorInvite({ token, user: freelancer });

  const [freelancerAfter] = await db
    .select()
    .from(users)
    .where(eq(users.id, freelancer.id))
    .limit(1);
  if (freelancerAfter.orgId !== freelancerOrgBefore) {
    throw new Error("Freelancer org_id must NOT change on collaborator accept");
  }
  console.log("freelancer org_id unchanged — ok");

  const [mem] = await db
    .select()
    .from(sessionMembers)
    .where(eq(sessionMembers.sessionId, session.id));
  const freelMem = (
    await db
      .select()
      .from(sessionMembers)
      .where(eq(sessionMembers.userId, freelancer.id))
  ).find((m) => m.sessionId === session.id);
  if (!freelMem?.isExternal) {
    throw new Error("Membership must be is_external");
  }
  console.log("is_external membership — ok");

  await requireSessionAccess(freelancer, session.id);

  let blocked = false;
  try {
    await requireSessionAccess(freelancer, other.id);
  } catch (e) {
    if (e instanceof AuthError && e.status === 403) blocked = true;
    else throw e;
  }
  if (!blocked) {
    throw new Error("Freelancer must not access other org session by URL");
  }
  console.log("cross-session blocked — ok");

  // Org invite for teammate
  let [teammate] = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, "verify_teammate_org"))
    .limit(1);
  if (!teammate) {
    const [torg] = await db
      .insert(orgs)
      .values({ name: "Teammate Temp Org" })
      .returning();
    const [created] = await db
      .insert(users)
      .values({
        clerkId: "verify_teammate_org",
        orgId: torg.id,
        email: "teammate-verify@example.com",
        name: "Teammate",
      })
      .returning();
    teammate = created;
  }

  const orgInv = await createOrgInvite({
    orgId: host.orgId!,
    createdBy: host.id,
    email: teammate.email!,
  });
  await acceptOrgInvite({ token: orgInv.token, user: teammate });
  const [tmAfter] = await db
    .select()
    .from(users)
    .where(eq(users.id, teammate.id))
    .limit(1);
  if (tmAfter.orgId !== host.orgId) {
    throw new Error("Org invite should move teammate into host org");
  }
  console.log("org invite join — ok");

  // Custom session type
  const custom = await createOrgSessionTemplate({
    orgId: host.orgId!,
    createdBy: host.id,
    name: "Verify Custom Type",
    fields: [
      { key: "goal", label: "Goal", type: "text" },
      { key: "notes", label: "Notes", type: "list" },
    ],
  });
  const loaded = await getOrgSessionTemplate(host.orgId!, custom.id);
  if (!loaded || loaded.fields.length !== 2) {
    throw new Error("Custom template not loaded");
  }

  const [customSession] = await db
    .insert(sessions)
    .values({
      orgId: host.orgId!,
      title: "Custom type session",
      status: "active",
      visibility: "internal_only",
      orgSessionTemplateId: custom.id,
      createdBy: host.id,
    })
    .returning();
  await db.insert(sessionMembers).values({
    sessionId: customSession.id,
    userId: host.id,
    role: "owner",
  });
  await seedCustomTemplateStateEvent({
    sessionId: customSession.id,
    actorId: host.id,
    template: custom,
  });
  console.log("custom session type seed — ok");

  console.log("ALL VERIFY CHECKS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
