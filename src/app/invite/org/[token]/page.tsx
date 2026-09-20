import OrgInviteClient from "./org-invite-client";

type PageProps = {
  params: Promise<{ token: string }>;
};

export default async function OrgInvitePage({ params }: PageProps) {
  const { token } = await params;
  return <OrgInviteClient token={token} />;
}
