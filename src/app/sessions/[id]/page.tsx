import { notFound } from "next/navigation";
import { AuthError } from "@/lib/auth-error";
import { requireAppUser } from "@/lib/auth";
import { getSessionAccess } from "@/lib/sessions/session-access";
import SessionRouter from "./session-router";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SessionPage({ params }: PageProps) {
  const { id } = await params;
  try {
    const user = await requireAppUser();
    const access = await getSessionAccess(user, id);
    if (!access.canView && !access.requestAccess) {
      notFound();
    }
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      /* middleware owns the sign-in redirect */
    } else if (!accessRequest(error)) {
      notFound();
    }
  }
  return <SessionRouter sessionId={id} />;
}

function accessRequest(error: unknown) {
  return error instanceof AuthError && error.status === 403;
}
