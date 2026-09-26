import { requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/workspace";
import OrganizationSettingsClient from "./organization-client";

export default async function OrganizationSettingsPage() {
  const user = await requireAppUser();
  const { org, membership } = await getActiveWorkspace(user);

  return (
    <OrganizationSettingsClient
      initialOrgId={org.id}
      initialOrgName={org.name}
      initialKind={org.kind}
      initialRole={membership.orgRole}
    />
  );
}
