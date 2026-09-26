"use client";

import {
  Building2,
  Check,
  Copy,
  Loader2,
  MailPlus,
  Search,
  Shield,
  UserMinus,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  FormEvent,
  useCallback,
  useEffect,
  useState,
} from "react";
import { cn } from "@/lib/utils";

type OrgInfo = {
  id: string;
  name: string;
  kind: string;
};

type Member = {
  userId: string;
  name: string | null;
  email: string | null;
  orgRole: "owner" | "admin" | "member";
  joinedAt: string | null;
  lastActiveAt: string | null;
  isYou: boolean;
};

type Invite = {
  id: string;
  email: string;
  expiresAt: string | null;
  accepted: boolean;
  invitePath: string;
};

type AuditEvent = {
  id: string;
  action: string;
  actorName: string | null;
  actorEmail: string | null;
  payload: Record<string, unknown>;
  createdAt: string | null;
};

function initials(label: string) {
  const parts = label.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  const chars =
    parts.length > 1 ? parts[0][0] + parts[1][0] : label.slice(0, 2);
  return chars.toUpperCase();
}

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function auditLabel(action: string, payload: Record<string, unknown>) {
  switch (action) {
    case "org_renamed":
      return `Renamed from “${payload.from}” to “${payload.to}”`;
    case "member_invited":
      return `Invited ${payload.email}`;
    case "invite_revoked":
      return `Revoked invite for ${payload.email}`;
    case "member_joined":
      return "Member joined";
    case "member_role_changed":
      return `Role ${payload.from} → ${payload.to}`;
    case "member_removed":
      return "Member removed";
    case "member_left":
      return "Member left";
    case "ownership_transferred":
      return "Ownership transferred";
    default:
      return action;
  }
}

export default function OrganizationSettingsClient({
  initialOrgId,
  initialOrgName,
  initialKind,
  initialRole,
}: {
  initialOrgId: string;
  initialOrgName: string;
  initialKind: string;
  initialRole: string;
}) {
  const router = useRouter();
  const personal = initialKind === "personal";
  const canManage = initialRole === "owner" || initialRole === "admin";
  const isOwner = initialRole === "owner";

  const [org, setOrg] = useState<OrgInfo>({
    id: initialOrgId,
    name: initialOrgName,
    kind: initialKind,
  });
  const [nameDraft, setNameDraft] = useState(initialOrgName);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameOk, setNameOk] = useState(false);

  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState("");
  const [membersLoading, setMembersLoading] = useState(!personal);

  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [audit, setAudit] = useState<AuditEvent[]>([]);

  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [removeImpact, setRemoveImpact] = useState<{
    drivingCount: number;
    ownedCount: number;
  } | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferUserId, setTransferUserId] = useState("");
  const [transferConfirm, setTransferConfirm] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [createTeamName, setCreateTeamName] = useState("");

  const loadMembers = useCallback(async () => {
    if (personal) return;
    setMembersLoading(true);
    try {
      const q = search.trim()
        ? `?q=${encodeURIComponent(search.trim())}`
        : "";
      const res = await fetch(`/api/orgs/${org.id}/members${q}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { members?: Member[]; error?: string };
      if (res.ok) setMembers(data.members ?? []);
    } finally {
      setMembersLoading(false);
    }
  }, [org.id, personal, search]);

  const loadInvites = useCallback(async () => {
    if (personal || !canManage) return;
    const res = await fetch(`/api/orgs/${org.id}/invites`, { cache: "no-store" });
    const data = (await res.json()) as { invites?: Invite[] };
    if (res.ok) setInvites((data.invites ?? []).filter((i) => !i.accepted));
  }, [org.id, personal, canManage]);

  const loadAudit = useCallback(async () => {
    if (personal || !canManage) return;
    const res = await fetch(`/api/orgs/${org.id}/audit`, { cache: "no-store" });
    const data = (await res.json()) as { events?: AuditEvent[] };
    if (res.ok) setAudit(data.events ?? []);
  }, [org.id, personal, canManage]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    void loadInvites();
    void loadAudit();
  }, [loadInvites, loadAudit]);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setNameSaving(true);
    setNameError(null);
    setNameOk(false);
    try {
      const res = await fetch(`/api/orgs/${org.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nameDraft }),
      });
      const data = (await res.json()) as {
        org?: OrgInfo;
        error?: string;
      };
      if (!res.ok) {
        setNameError(data.error ?? "Could not rename");
        return;
      }
      if (data.org) {
        setOrg(data.org);
        setNameDraft(data.org.name);
      }
      setNameOk(true);
      void loadAudit();
    } finally {
      setNameSaving(false);
    }
  }

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    setInviteBusy(true);
    setInviteError(null);
    try {
      const res = await fetch(`/api/orgs/${org.id}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setInviteError(data.error ?? "Invite failed");
        return;
      }
      setInviteEmail("");
      void loadInvites();
      void loadAudit();
    } finally {
      setInviteBusy(false);
    }
  }

  async function revokeInvite(id: string) {
    await fetch(`/api/orgs/${org.id}/invites/${id}`, { method: "DELETE" });
    void loadInvites();
    void loadAudit();
  }

  async function changeRole(userId: string, orgRole: "admin" | "member") {
    setActionError(null);
    const res = await fetch(`/api/orgs/${org.id}/members/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orgRole }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionError(data.error ?? "Could not change role");
      return;
    }
    void loadMembers();
    void loadAudit();
  }

  async function openRemove(m: Member) {
    setRemoveTarget(m);
    setRemoveImpact(null);
    const res = await fetch(`/api/orgs/${org.id}/members/${m.userId}`);
    const data = (await res.json()) as {
      impact?: { drivingCount: number; ownedCount: number };
    };
    if (res.ok && data.impact) setRemoveImpact(data.impact);
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    setRemoveBusy(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/orgs/${org.id}/members/${removeTarget.userId}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionError(data.error ?? "Could not remove");
        return;
      }
      setRemoveTarget(null);
      void loadMembers();
      void loadAudit();
    } finally {
      setRemoveBusy(false);
    }
  }

  async function confirmLeave() {
    setRemoveBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/orgs/${org.id}/leave`, { method: "POST" });
      const data = (await res.json()) as { error?: string; orgName?: string };
      if (!res.ok) {
        setActionError(data.error ?? "Could not leave");
        return;
      }
      try {
        sessionStorage.setItem(
          "mp_toast",
          JSON.stringify({
            message: `You left ${data.orgName ?? org.name}.`,
            t: Date.now(),
          })
        );
      } catch {
        /* ignore */
      }
      router.push("/sessions");
      router.refresh();
    } finally {
      setRemoveBusy(false);
    }
  }

  async function confirmTransfer(e: FormEvent) {
    e.preventDefault();
    setTransferBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/orgs/${org.id}/transfer-ownership`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: transferUserId,
          confirmName: transferConfirm,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionError(data.error ?? "Transfer failed");
        return;
      }
      setTransferOpen(false);
      router.refresh();
    } finally {
      setTransferBusy(false);
    }
  }

  async function createTeam(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    const res = await fetch("/api/orgs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: createTeamName }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionError(data.error ?? "Could not create");
      return;
    }
    router.push("/settings/organization");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-6 py-10">
      <header>
        <h1 className="font-[family-name:var(--font-outfit)] text-2xl font-semibold tracking-[-0.02em] text-[#141414]">
          Organization settings
        </h1>
        <p className="mt-1.5 text-[14px] text-[#5C5A55]">
          {personal
            ? "Personal workspace — only you"
            : `Team organization · your org role: ${initialRole}`}
        </p>
      </header>

      {actionError ? (
        <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
          {actionError}
        </p>
      ) : null}

      {/* A) General */}
      <section className="rounded-[8px] border border-[#E8E4DC] bg-[#FFFEFB] p-5">
        <div className="flex items-start gap-3">
          <Building2 className="mt-0.5 size-4 text-[#5C5A55]" strokeWidth={1.75} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-[#141414]">General</h2>
            <p className="mt-0.5 text-[12px] text-[#5C5A55]">
              {personal ? (
                <span className="inline-flex rounded-[4px] border border-[#E8E4DC] bg-[#F7F5F0] px-1.5 py-0.5 text-[11px] font-medium text-[#5C5A55]">
                  Personal workspace — only you
                </span>
              ) : (
                <span className="inline-flex rounded-[4px] border border-[#E8E4DC] bg-[#F7F5F0] px-1.5 py-0.5 text-[11px] font-medium text-[#5C5A55]">
                  Team organization
                </span>
              )}
            </p>
            <form onSubmit={(e) => void saveName(e)} className="mt-4 flex flex-wrap items-end gap-2">
              <label className="min-w-[200px] flex-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-[#5C5A55]">
                  Name
                </span>
                <input
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  readOnly={!canManage}
                  maxLength={60}
                  className={cn(
                    "mt-1 w-full rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-2 text-[14px] text-[#141414] outline-none",
                    canManage
                      ? "focus:border-[#E85D33] focus:ring-1 focus:ring-[#E85D33]/30"
                      : "cursor-default text-[#5C5A55]"
                  )}
                />
              </label>
              {canManage ? (
                <button
                  type="submit"
                  disabled={nameSaving || nameDraft.trim() === org.name}
                  className="h-10 rounded-[6px] bg-[#E85D33] px-4 text-[13px] font-medium text-white hover:bg-[#d54f28] disabled:opacity-50"
                >
                  {nameSaving ? "Saving…" : "Save"}
                </button>
              ) : null}
            </form>
            {nameError ? (
              <p className="mt-2 text-[12px] text-red-700">{nameError}</p>
            ) : null}
            {nameOk ? (
              <p className="mt-2 text-[12px] text-[#5C5A55]">Saved.</p>
            ) : null}

            {personal ? (
              <div className="mt-5 rounded-[6px] border border-[#E8E4DC] bg-[#F7F5F0] p-4">
                <p className="text-[13px] text-[#5C5A55]">
                  Invite teammates by creating a Team organization. Your Personal
                  workspace stays yours.
                </p>
                <button
                  type="button"
                  onClick={() => setCreateTeamOpen(true)}
                  className="mt-3 rounded-[6px] bg-[#E85D33] px-3 py-1.5 text-[13px] font-medium text-white hover:bg-[#d54f28]"
                >
                  Create team organization
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {!personal ? (
        <>
          {/* B) Members */}
          <section className="rounded-[8px] border border-[#E8E4DC] bg-[#FFFEFB] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-[#5C5A55]" strokeWidth={1.75} />
                <h2 className="text-[15px] font-semibold text-[#141414]">
                  Members
                </h2>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#5C5A55]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or email"
                  className="h-9 w-56 rounded-[6px] border border-[#E8E4DC] bg-white pl-8 pr-3 text-[13px] outline-none focus:border-[#E85D33]"
                />
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E8E4DC] text-[11px] uppercase tracking-wide text-[#5C5A55]">
                    <th className="pb-2 font-medium">Member</th>
                    <th className="pb-2 font-medium">Org role</th>
                    <th className="pb-2 font-medium">Joined</th>
                    <th className="pb-2 font-medium">Last active</th>
                    <th className="pb-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {membersLoading ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-[#5C5A55]">
                        <Loader2 className="inline size-4 animate-spin" /> Loading…
                      </td>
                    </tr>
                  ) : members.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-[#5C5A55]">
                        No members match.
                      </td>
                    </tr>
                  ) : (
                    members.map((m) => (
                      <tr
                        key={m.userId}
                        className="border-b border-[#E8E4DC]/70"
                      >
                        <td className="py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex size-8 items-center justify-center rounded-full bg-[#141414] text-[10px] font-semibold text-[#F7F5F0]">
                              {initials(m.name || m.email || "?")}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#141414]">
                                {m.name || "Unnamed"}
                                {m.isYou ? (
                                  <span className="ml-1.5 text-[11px] font-normal text-[#5C5A55]">
                                    You
                                  </span>
                                ) : null}
                              </p>
                              <p className="truncate text-[12px] text-[#5C5A55]">
                                {m.email || "—"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 capitalize text-[#141414]">
                          {isOwner && !m.isYou && m.orgRole !== "owner" ? (
                            <select
                              value={m.orgRole}
                              onChange={(e) =>
                                void changeRole(
                                  m.userId,
                                  e.target.value as "admin" | "member"
                                )
                              }
                              className="rounded-[4px] border border-[#E8E4DC] bg-white px-2 py-1 text-[12px]"
                            >
                              <option value="admin">Admin</option>
                              <option value="member">Member</option>
                            </select>
                          ) : (
                            m.orgRole
                          )}
                        </td>
                        <td className="py-3 text-[#5C5A55]">
                          {fmtDate(m.joinedAt)}
                        </td>
                        <td className="py-3 text-[#5C5A55]">
                          {fmtDate(m.lastActiveAt)}
                        </td>
                        <td className="py-3">
                          {!m.isYou &&
                          ((isOwner && m.orgRole !== "owner") ||
                            (initialRole === "admin" &&
                              m.orgRole === "member")) ? (
                            <button
                              type="button"
                              onClick={() => void openRemove(m)}
                              className="inline-flex items-center gap-1 rounded-[4px] border border-[#E8E4DC] px-2 py-1 text-[12px] text-[#5C5A55] hover:border-red-300 hover:text-red-700"
                            >
                              <UserMinus className="size-3" />
                              Remove
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* C) Invites */}
          {canManage ? (
            <section className="rounded-[8px] border border-[#E8E4DC] bg-[#FFFEFB] p-5">
              <div className="flex items-center gap-2">
                <MailPlus className="size-4 text-[#5C5A55]" strokeWidth={1.75} />
                <h2 className="text-[15px] font-semibold text-[#141414]">
                  Invite members
                </h2>
              </div>
              <form
                onSubmit={(e) => void sendInvite(e)}
                className="mt-4 flex flex-wrap gap-2"
              >
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="h-10 min-w-[220px] flex-1 rounded-[6px] border border-[#E8E4DC] bg-white px-3 text-[14px] outline-none focus:border-[#E85D33]"
                />
                <button
                  type="submit"
                  disabled={inviteBusy}
                  className="h-10 rounded-[6px] bg-[#E85D33] px-4 text-[13px] font-medium text-white hover:bg-[#d54f28] disabled:opacity-50"
                >
                  {inviteBusy ? "Sending…" : "Send invite"}
                </button>
              </form>
              {inviteError ? (
                <p className="mt-2 text-[12px] text-red-700">{inviteError}</p>
              ) : null}
              <ul className="mt-4 space-y-2">
                {invites.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#E8E4DC] bg-[#F7F5F0] px-3 py-2 text-[13px]"
                  >
                    <div>
                      <p className="font-medium text-[#141414]">{inv.email}</p>
                      <p className="text-[11px] text-[#5C5A55]">
                        Expires {fmtDate(inv.expiresAt)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const url = `${window.location.origin}${inv.invitePath}`;
                          await navigator.clipboard.writeText(url);
                          setCopiedId(inv.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[#E8E4DC] bg-white px-2 py-1 text-[12px]"
                      >
                        {copiedId === inv.id ? (
                          <Check className="size-3 text-[#E85D33]" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        Copy link
                      </button>
                      <button
                        type="button"
                        onClick={() => void revokeInvite(inv.id)}
                        className="rounded-[4px] border border-[#E8E4DC] bg-white px-2 py-1 text-[12px] text-[#5C5A55] hover:border-red-300 hover:text-red-700"
                      >
                        Revoke invite
                      </button>
                    </div>
                  </li>
                ))}
                {invites.length === 0 ? (
                  <li className="text-[13px] text-[#5C5A55]">No pending invites.</li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {/* F/G Leave / Transfer */}
          <section className="rounded-[8px] border border-[#E8E4DC] bg-[#FFFEFB] p-5">
            <div className="flex items-center gap-2">
              <Shield className="size-4 text-[#5C5A55]" strokeWidth={1.75} />
              <h2 className="text-[15px] font-semibold text-[#141414]">
                Ownership & leave
              </h2>
            </div>
            {isOwner ? (
              <div className="mt-3 space-y-3 text-[13px] text-[#5C5A55]">
                <p>
                  As Owner you cannot leave until you transfer ownership to another
                  member.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTransferOpen(true);
                    setTransferUserId("");
                    setTransferConfirm("");
                  }}
                  className="rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-1.5 font-medium text-[#141414] hover:bg-[#F7F5F0]"
                >
                  Transfer ownership
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLeaveOpen(true)}
                className="mt-3 rounded-[6px] border border-red-200 bg-white px-3 py-1.5 text-[13px] font-medium text-red-700 hover:bg-red-50"
              >
                Leave organization
              </button>
            )}
          </section>

          {/* Activity */}
          {canManage ? (
            <section className="rounded-[8px] border border-[#E8E4DC] bg-[#FFFEFB] p-5">
              <h2 className="text-[15px] font-semibold text-[#141414]">
                Activity
              </h2>
              <ul className="mt-3 space-y-2">
                {audit.map((ev) => (
                  <li
                    key={ev.id}
                    className="border-b border-[#E8E4DC]/80 py-2 text-[13px] last:border-0"
                  >
                    <p className="text-[#141414]">
                      {auditLabel(ev.action, ev.payload ?? {})}
                    </p>
                    <p className="text-[11px] text-[#5C5A55]">
                      {ev.actorName || ev.actorEmail || "System"} ·{" "}
                      {fmtDate(ev.createdAt)}
                    </p>
                  </li>
                ))}
                {audit.length === 0 ? (
                  <li className="text-[13px] text-[#5C5A55]">No activity yet.</li>
                ) : null}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}

      {/* Remove confirm */}
      {removeTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-[8px] border border-[#E8E4DC] bg-[#F7F5F0] p-5 shadow-lg">
            <h3 className="text-[16px] font-semibold text-[#141414]">
              Remove {removeTarget.name || removeTarget.email}?
            </h3>
            <p className="mt-2 text-[13px] text-[#5C5A55]">
              {removeTarget.name || "This member"} drives{" "}
              {removeImpact?.drivingCount ?? "…"} session
              {(removeImpact?.drivingCount ?? 0) === 1 ? "" : "s"} and owns{" "}
              {removeImpact?.ownedCount ?? "…"} session
              {(removeImpact?.ownedCount ?? 0) === 1 ? "" : "s"} in this
              organization. Control returns to session Owners; their event history
              stays.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="rounded-[6px] px-3 py-1.5 text-[13px] text-[#5C5A55]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removeBusy}
                onClick={() => void confirmRemove()}
                className="rounded-[6px] border border-red-300 bg-white px-3 py-1.5 text-[13px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {removeBusy ? "Removing…" : "Remove member"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {leaveOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md rounded-[8px] border border-[#E8E4DC] bg-[#F7F5F0] p-5 shadow-lg">
            <h3 className="text-[16px] font-semibold text-[#141414]">
              Leave {org.name}?
            </h3>
            <p className="mt-2 text-[13px] text-[#5C5A55]">
              You’ll lose access to this Team organization’s sessions. Your
              Personal workspace and other teams stay intact.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeaveOpen(false)}
                className="rounded-[6px] px-3 py-1.5 text-[13px] text-[#5C5A55]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removeBusy}
                onClick={() => void confirmLeave()}
                className="rounded-[6px] border border-red-300 bg-white px-3 py-1.5 text-[13px] font-medium text-red-700 hover:bg-red-50"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {transferOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <form
            onSubmit={(e) => void confirmTransfer(e)}
            className="w-full max-w-md rounded-[8px] border border-[#E8E4DC] bg-[#F7F5F0] p-5 shadow-lg"
          >
            <h3 className="text-[16px] font-semibold text-[#141414]">
              Transfer ownership
            </h3>
            <p className="mt-2 text-[13px] text-[#5C5A55]">
              The new owner becomes Owner; you become Admin.
            </p>
            <label className="mt-4 block text-[12px] font-medium text-[#5C5A55]">
              New owner
              <select
                required
                value={transferUserId}
                onChange={(e) => setTransferUserId(e.target.value)}
                className="mt-1 w-full rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-2 text-[14px] text-[#141414]"
              >
                <option value="">Select member…</option>
                {members
                  .filter((m) => !m.isYou)
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name || m.email} ({m.orgRole})
                    </option>
                  ))}
              </select>
            </label>
            <label className="mt-3 block text-[12px] font-medium text-[#5C5A55]">
              Type “{org.name}” to confirm
              <input
                required
                value={transferConfirm}
                onChange={(e) => setTransferConfirm(e.target.value)}
                className="mt-1 w-full rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-2 text-[14px]"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferOpen(false)}
                className="rounded-[6px] px-3 py-1.5 text-[13px] text-[#5C5A55]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={transferBusy}
                className="rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-1.5 text-[13px] font-medium text-[#141414] hover:bg-white disabled:opacity-50"
              >
                {transferBusy ? "Transferring…" : "Transfer"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {createTeamOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <form
            onSubmit={(e) => void createTeam(e)}
            className="w-full max-w-sm rounded-[8px] border border-[#E8E4DC] bg-[#F7F5F0] p-5 shadow-lg"
          >
            <h3 className="text-[16px] font-semibold text-[#141414]">
              Create team organization
            </h3>
            <input
              autoFocus
              required
              value={createTeamName}
              onChange={(e) => setCreateTeamName(e.target.value)}
              placeholder="Organization name"
              className="mt-4 w-full rounded-[6px] border border-[#E8E4DC] bg-white px-3 py-2 text-[14px]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateTeamOpen(false)}
                className="rounded-[6px] px-3 py-1.5 text-[13px] text-[#5C5A55]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-[6px] bg-[#E85D33] px-3 py-1.5 text-[13px] font-medium text-white"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
