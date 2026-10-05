import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAppUser } from "@/lib/auth";
import {
  getActiveWorkspace,
  listUserWorkspaces,
  setActiveWorkspace,
  userIsOrgMember,
} from "@/lib/org/workspace";
import OrganizationSettingsClient from "./organization-client";

type PageProps = {
  searchParams: Promise<{ org?: string }>;
};

/**
 * /settings/organization — settings for the active workspace.
 * Optional ?org=<id> switches active workspace first (e.g. opened from a session).
 */
export default async function OrganizationSettingsPage({ searchParams }: PageProps) {
  let user = await requireAppUser();
  const sp = await searchParams;
  const requestedOrgId = sp.org?.trim();

  if (requestedOrgId) {
    const isMember = await userIsOrgMember(requestedOrgId, user.id);
    if (isMember) {
      await setActiveWorkspace(user.id, requestedOrgId);
      const [fresh] = await db
        .select()
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);
      if (fresh) user = fresh;
    }
  }

  const { org, membership } = await getActiveWorkspace(user);
  const workspaces = await listUserWorkspaces(user.id, org.id);

  return (
    <OrganizationSettingsClient
      key={org.id}
      initialOrgId={org.id}
      initialOrgName={org.name}
      initialKind={org.kind}
      initialRole={membership.orgRole}
      initialWorkspaces={workspaces.map((w) => ({
        orgId: w.orgId,
        name: w.name,
        kind: w.kind,
        orgRole: w.orgRole,
        memberCount: w.memberCount,
        isActive: w.isActive,
      }))}
    />
  );
}
