import CollaboratorInviteClient from "./collaborator-invite-client";

type PageProps = {
  params: Promise<{ token: string }>;
};

export default async function CollaboratorInvitePage({ params }: PageProps) {
  const { token } = await params;
  return <CollaboratorInviteClient token={token} />;
}
