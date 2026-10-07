import { AuthError, jsonError, requireAppUser } from "@/lib/auth";
import { getActiveWorkspace } from "@/lib/org/workspace";
import {
  listOrgMemoryFacts,
  listPendingMemoryFacts,
  serializeFact,
} from "@/lib/memory/memory";

/**
 * GET /api/org/memory — pending (default) or filtered memory facts for curation.
 * Query: ?status=pending|curated|rejected|all
 */
export async function GET(request: Request) {
  try {
    const user = await requireAppUser();
    const { org } = await getActiveWorkspace(user);
    const orgId = org.id;
    const url = new URL(request.url);
    const status = url.searchParams.get("status") ?? "pending";

    if (status === "all") {
      const facts = await listOrgMemoryFacts(orgId);
      return Response.json({
        facts: await Promise.all(facts.map(serializeFact)),
      });
    }

    if (status === "pending") {
      const facts = await listPendingMemoryFacts(orgId);
      return Response.json({
        facts: await Promise.all(facts.map(serializeFact)),
      });
    }

    if (status !== "curated" && status !== "rejected") {
      return Response.json(
        { error: 'status must be pending | curated | rejected | all' },
        { status: 400 }
      );
    }

    const facts = await listOrgMemoryFacts(orgId, status);
    return Response.json({
      facts: await Promise.all(facts.map(serializeFact)),
    });
  } catch (error) {
    return jsonError(error);
  }
}
