"use client";

import { useEffect, useState } from "react";
import ArchitectureSessionView from "./architecture-session-view";
import IncidentSessionView from "./incident-session-view";
import SessionViewClient from "./session-view-client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Picks IncidentSessionView / ArchitectureSessionView / generic SessionViewClient
 * from sessions.session_template after the first detail fetch.
 * Org custom types (orgSessionTemplateId) use SessionViewClient + CustomTemplatePanels.
 */
export default function SessionRouter({ sessionId }: { sessionId: string }) {
  const [template, setTemplate] = useState<string | null | undefined>(
    undefined
  );
  const [error, setError] = useState<string | null>(null);
  const [requestAccess, setRequestAccess] = useState<{ orgName: string } | null>(
    null
  );
  const [requestRole, setRequestRole] = useState("co_pilot");
  const [requested, setRequested] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}`);
        const data = (await res.json().catch(() => null)) as {
          session?: {
            sessionTemplate?: string | null;
            orgSessionTemplateId?: string | null;
          };
          error?: string;
          reason?: string;
          orgName?: string;
        } | null;
        if (res.status === 403 && data?.reason === "request_access") {
          if (!cancelled) {
            setError(null);
            setRequestAccess({ orgName: data.orgName ?? "this team" });
            setTemplate(null);
          }
          return;
        }
        if (!res.ok || !data?.session) {
          throw new Error(data?.error ?? `Failed to load (${res.status})`);
        }
        if (!cancelled) {
          // Prefer built-in wrappers only when session_template is set (not custom).
          setTemplate(data.session.sessionTemplate ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
          setTemplate(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (requestAccess) {
    return (
      <main className="mx-auto max-w-lg px-4 py-16" data-testid="request-access-page">
        <p className="text-sm text-[#141414]">
          This session is private in {requestAccess.orgName}.{" "}
          <span className="font-medium">Request access</span>
        </p>
        <div className="mt-4 flex items-center gap-2">
          <Select
            value={requestRole}
            onValueChange={(value) => setRequestRole(value ?? "co_pilot")}
          >
            <SelectTrigger data-testid="request-access-role" className="w-40">
              <SelectValue>{requestRole.replaceAll("_", " ")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="reviewer">Reviewer</SelectItem>
              <SelectItem value="co_pilot">Co-Pilot</SelectItem>
              <SelectItem value="pilot">Pilot</SelectItem>
            </SelectContent>
          </Select>
          <button
            type="button"
            data-testid="request-access-submit"
            className="text-sm font-medium text-[#E85D33]"
            onClick={() => {
              void fetch(`/api/sessions/${sessionId}/access-requests`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ requested_role: requestRole }),
              }).then((res) => {
                if (res.ok) setRequested(true);
              });
            }}
          >
            Request access
          </button>
        </div>
        {requested ? (
          <p className="mt-3 text-sm text-[#5C5A55]">Request sent.</p>
        ) : null}
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      </main>
    );
  }

  if (template === undefined) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm text-neutral-500">Loading session…</p>
      </main>
    );
  }

  if (template === "incident_response") {
    return <IncidentSessionView sessionId={sessionId} />;
  }
  if (template === "architecture_decision") {
    return <ArchitectureSessionView sessionId={sessionId} />;
  }
  // Other built-ins, org custom types, and generic → SessionViewClient
  // (reads session.sessionTemplate / orgSessionTemplateId itself).
  return <SessionViewClient sessionId={sessionId} />;
}
