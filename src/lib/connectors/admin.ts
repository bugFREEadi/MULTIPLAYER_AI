import "server-only";

import type { AppUser } from "@/lib/auth";
import { AuthError } from "@/lib/auth-error";
import { getActiveWorkspace } from "@/lib/org/workspace";

/** Connector connections and settings are an Owner/Admin matter. */
export async function requireWorkspaceAdmin(user: AppUser) {
  const workspace = await getActiveWorkspace(user);
  const role = workspace.membership.orgRole;
  if (role !== "owner" && role !== "admin") {
    throw new AuthError("Only a workspace Owner or Admin can change connections", 403);
  }
  return workspace;
}
