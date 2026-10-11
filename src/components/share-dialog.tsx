"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/app-toast";
import { PERSONAL_SHARE_NOTE, TEAM_ADMIN_VIEW_NOTE } from "@/lib/workspace-help";

const ADD_ROLES = [
  { value: "pilot", label: "Pilot" },
  { value: "co_pilot", label: "Co-Pilot" },
  { value: "reviewer", label: "Reviewer" },
  { value: "observer", label: "Observer" },
  { value: "auditor", label: "Auditor" },
] as const;

type Member = {
  userId: string;
  role: string;
  name: string | null;
  email: string | null;
  isGuest?: boolean | null;
};

type RequestRow = {
  id: string;
  userId: string;
  requestedRole: string;
  name: string | null;
  email: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  /** `null` until the caller knows which workspace the session belongs to. */
  personal: boolean | null;
  teamName: string;
  generalAccess: string;
  teamAccessRole: string;
  members: Member[];
  canManage: boolean;
  onChanged: () => void;
};

export function ShareDialog({
  open,
  onOpenChange,
  sessionId,
  personal,
  teamName,
  generalAccess,
  teamAccessRole,
  members,
  canManage,
  onChanged,
}: Props) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("observer");
  const [access, setAccess] = useState(generalAccess);
  const [teamRole, setTeamRole] = useState(teamAccessRole);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    setAccess(generalAccess);
    setTeamRole(teamAccessRole);
  }, [generalAccess, teamAccessRole, open]);

  useEffect(() => {
    // Access requests are a team-only concept, so hold off until we know.
    if (!open || personal !== false) return;
    let cancelled = false;
    async function load() {
      const res = await fetch(`/api/sessions/${sessionId}/access-requests`);
      const data = (await res.json().catch(() => null)) as {
        requests?: RequestRow[];
      } | null;
      if (!cancelled) setRequests(data?.requests ?? []);
    }
    void load();
    const timer = window.setInterval(() => void load(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, personal, sessionId]);

  async function saveAccess(nextAccess: string, nextRole: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/sessions/${sessionId}/general-access`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        general_access: nextAccess,
        team_access_role: nextRole,
      }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (!res.ok) {
      setError(data?.error ?? "Could not update access");
      return;
    }
    onChanged();
  }

  async function addPerson() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/sessions/${sessionId}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (!res.ok) {
      setError(data?.error ?? "Could not add them");
      return;
    }
    setEmail("");
    onChanged();
  }

  async function changeMemberRole(member: Member, next: string) {
    const email = member.email?.trim() ?? "";
    if (!email && !member.userId) {
      const message = "Could not change role — this person has no email on the session";
      setError(message);
      toast(message, { tone: "error" });
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/sessions/${sessionId}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: email || undefined,
        user_id: member.userId,
        role: next,
      }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (!res.ok) {
      const message = data?.error ?? "Could not change role";
      setError(message);
      toast(message, { tone: "error" });
      return;
    }
    onChanged();
  }

  async function resolve(requestId: string, action: "approve" | "deny", asRole?: string) {
    setBusy(true);
    const res = await fetch(`/api/sessions/${sessionId}/access-requests`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ request_id: requestId, action, role: asRole }),
    });
    setBusy(false);
    if (res.ok) {
      setRequests((prev) => prev.filter((row) => row.id !== requestId));
      onChanged();
    }
  }

  const people = members.filter((m) => !m.isGuest);
  const guests = members.filter((m) => m.isGuest);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-[#FBFAF7]" data-testid="share-dialog">
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
        </DialogHeader>

        {personal === null ? (
          // Showing the team controls before the workspace is known would
          // offer team sharing on a personal session for a frame or two.
          <p className="text-sm text-[#5C5A55]" data-testid="share-loading">
            Loading sharing options…
          </p>
        ) : personal ? (
          <p className="text-sm text-[#5C5A55]" data-testid="personal-share-note">
            {PERSONAL_SHARE_NOTE}
          </p>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-medium text-[#5C5A55]">
              Add people from {teamName}
            </label>
            <div className="flex gap-2">
              <input
                data-testid="share-add-email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@team.com"
                className="h-9 min-w-0 flex-1 rounded-[6px] border border-[#E6E2D9] bg-white px-2 text-sm"
              />
              <Select value={role} onValueChange={(value) => setRole(value ?? "observer")}>
                <SelectTrigger data-testid="share-add-role" className="w-32">
                  <SelectValue>{ADD_ROLES.find((r) => r.value === role)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ADD_ROLES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                data-testid="share-add-person"
                disabled={!canManage || busy || !email.trim()}
                onClick={() => void addPerson()}
              >
                Add
              </Button>
            </div>
          </div>
        )}

        {personal === false ? (
          <div className="space-y-2" data-testid="general-access">
            <p className="text-xs font-medium text-[#5C5A55]">General access</p>
            <Select
              value={access}
              onValueChange={(value) => {
                const next = value ?? "private";
                setAccess(next);
                void saveAccess(next, teamRole);
              }}
            >
              <SelectTrigger data-testid="general-access-select">
                <SelectValue>
                  {access === "team" ? `Everyone in ${teamName}` : "Only people invited"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="private">Only people invited</SelectItem>
                <SelectItem value="team">Everyone in {teamName}</SelectItem>
              </SelectContent>
            </Select>
            {access === "team" ? (
              <Select
                value={teamRole}
                onValueChange={(value) => {
                  const next = value === "reviewer" ? "reviewer" : "observer";
                  setTeamRole(next);
                  void saveAccess(access, next);
                }}
              >
                <SelectTrigger data-testid="team-access-role-select">
                  <SelectValue>
                    {teamRole === "reviewer"
                      ? "can suggest (Reviewer)"
                      : "can view (Observer)"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="observer">can view (Observer)</SelectItem>
                  <SelectItem value="reviewer">can suggest (Reviewer)</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
          </div>
        ) : null}

        <div data-testid="people-with-access">
          <p className="text-xs font-medium text-[#5C5A55]">People with access</p>
          <ul className="mt-2 space-y-2">
            {people.map((member) => (
              <li key={member.userId} className="flex items-center justify-between gap-2 text-sm">
                <span>{member.name || member.email || "Member"}</span>
                {canManage && member.role !== "owner" ? (
                  <Select
                    value={member.role}
                    onValueChange={(value) => {
                      if (value) void changeMemberRole(member, value);
                    }}
                  >
                    <SelectTrigger className="w-32" data-testid={`share-role-${member.userId}`}>
                      <SelectValue>
                        {ADD_ROLES.find((r) => r.value === member.role)?.label ?? member.role}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {ADD_ROLES.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-[#5C5A55] capitalize">
                    {member.role.replaceAll("_", " ")}
                  </span>
                )}
              </li>
            ))}
            {personal === false && access === "team" ? (
              <li className="text-sm text-[#141414]" data-testid="everyone-in-team">
                Everyone in {teamName} · {teamRole === "reviewer" ? "can suggest" : "can view"}
              </li>
            ) : null}
            {personal === false ? (
              <li className="text-sm text-[#8A8780]" data-testid="owners-admins-locked">
                {TEAM_ADMIN_VIEW_NOTE}
              </li>
            ) : null}
            {guests.map((guest) => (
              <li key={guest.userId} className="text-sm" data-testid="share-guest-row">
                {guest.name || guest.email || "Guest"} · guest link · {guest.role.replaceAll("_", " ")}
              </li>
            ))}
          </ul>
        </div>

        {requests.length > 0 ? (
          <ul className="space-y-2" data-testid="access-request-list">
            {requests.map((row) => (
              <RequestActions
                key={row.id}
                row={row}
                busy={busy}
                onResolve={resolve}
              />
            ))}
          </ul>
        ) : null}

        {error ? <p className="text-sm text-[#B42318]">{error}</p> : null}

        <Link
          href="/help/roles#who-can-see"
          className="text-sm text-[#E85D33] underline-offset-2 hover:underline"
          data-testid="share-learn-more"
        >
          Learn more
        </Link>
      </DialogContent>
    </Dialog>
  );
}

function RequestActions({
  row,
  busy,
  onResolve,
}: {
  row: RequestRow;
  busy: boolean;
  onResolve: (id: string, action: "approve" | "deny", role?: string) => void;
}) {
  const [asRole, setAsRole] = useState(row.requestedRole);
  const label = row.name || row.email || "Someone";
  return (
    <li className="rounded-[6px] border border-[#E6E2D9] bg-white p-2 text-sm" data-testid="access-request-toast">
      <p>
        {label} requests {asRole.replaceAll("_", "-")}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <Select value={asRole} onValueChange={(value) => setAsRole(value ?? row.requestedRole)}>
          <SelectTrigger data-testid="approve-as" className="w-36">
            <SelectValue>
              Approve as {ADD_ROLES.find((r) => r.value === asRole)?.label ?? asRole}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {ADD_ROLES.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          data-testid="approve-request"
          disabled={busy}
          onClick={() => onResolve(row.id, "approve", asRole)}
        >
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="deny-request"
          disabled={busy}
          onClick={() => onResolve(row.id, "deny")}
        >
          Deny
        </Button>
      </div>
    </li>
  );
}
