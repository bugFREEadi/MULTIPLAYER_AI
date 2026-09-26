"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

export type ControlMode = "open" | "request" | "locked";

export type ControlState = {
  mode: ControlMode;
  controller: {
    userId: string;
    name: string | null;
    email: string | null;
    role: string;
  } | null;
  pendingRequests: Array<{
    id: string;
    requesterUserId: string;
    requesterName: string | null;
    requesterRole: string | null;
    status: string;
    createdAt: string;
    expiresAt: string;
  }>;
  myCooldownUntil: string | null;
  myPendingRequestId: string | null;
};

type Member = {
  userId: string;
  role: string;
  name: string | null;
  email: string | null;
};

function displayName(opts: {
  name?: string | null;
  email?: string | null;
  userId: string;
}): string {
  return (
    opts.name?.trim() ||
    opts.email?.trim() ||
    opts.userId.slice(0, 8)
  );
}

function roleLabel(role: string): string {
  return role.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function useCountdown(expiresAt: string | null): number {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!expiresAt) {
      setRemaining(0);
      return;
    }
    const tick = () => {
      const ms = new Date(expiresAt).getTime() - Date.now();
      setRemaining(Math.max(0, Math.ceil(ms / 1000)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [expiresAt]);
  return remaining;
}

type Props = {
  control: ControlState | null;
  membership: { role: string; userId?: string; isGuest?: boolean | null } | null;
  members: Member[];
  busy: boolean;
  disabled?: boolean;
  onTake: () => void;
  onRequest: () => void;
  onCancel: (requestId: string) => void;
  onRelease: () => void;
  onRevoke: () => void;
  onRespond: (requestId: string, decision: "approve" | "deny") => void;
  onHandTo: (memberId: string) => void;
  onModeChange: (mode: ControlMode) => void;
  onOpenRoles?: () => void;
};

export function SessionControlBar({
  control,
  membership,
  members,
  busy,
  disabled,
  onTake,
  onRequest,
  onCancel,
  onRelease,
  onRevoke,
  onRespond,
  onHandTo,
  onModeChange,
  onOpenRoles,
}: Props) {
  const [handOpen, setHandOpen] = useState(false);
  const myId = membership?.userId;
  const myRole = membership?.role ?? "";
  const isOwner = myRole === "owner";
  const isPilot = myRole === "pilot";
  const isCoPilot = myRole === "co_pilot";
  const isDriver = isOwner || isPilot || isCoPilot;
  const isGuest = Boolean(membership?.isGuest);

  const controller = control?.controller ?? null;
  const iAmController = Boolean(controller && myId && controller.userId === myId);
  const mode = control?.mode ?? "request";

  const myPending = useMemo(() => {
    if (!control?.myPendingRequestId) return null;
    return (
      control.pendingRequests.find((r) => r.id === control.myPendingRequestId) ??
      null
    );
  }, [control]);

  const countdown = useCountdown(myPending?.expiresAt ?? null);
  const cooldownUntil = control?.myCooldownUntil
    ? new Date(control.myCooldownUntil)
    : null;
  const cooldownSecs = cooldownUntil
    ? Math.max(0, Math.ceil((cooldownUntil.getTime() - Date.now()) / 1000))
    : 0;

  const canSeeRequests = iAmController || isOwner;
  const pendingForMe = canSeeRequests ? (control?.pendingRequests ?? []) : [];

  const controllerLabel = controller
    ? `${displayName(controller)} (${roleLabel(controller.role)})`
    : "Nobody";

  const eligibleHandTargets = members.filter(
    (m) =>
      (m.role === "owner" || m.role === "pilot" || m.role === "co_pilot") &&
      m.userId !== controller?.userId
  );

  const showRevoke =
    !iAmController &&
    controller &&
    ((isOwner && controller.userId !== myId) ||
      (isPilot && controller.role === "co_pilot"));

  if (!control) {
    return (
      <div
        data-testid="control-bar"
        className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--muted-foreground)]"
      >
        Loading control…
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="control-bar">
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-testid="current-controller"
          className="meta-pill"
        >
          <span className="text-[var(--text-tertiary)]">Driving</span>
          <span>
            {controllerLabel}
            {iAmController ? " (you)" : ""}
          </span>
        </span>
        <span
          data-testid="control-mode-badge"
          className="meta-pill capitalize"
        >
          {mode}
        </span>

        {iAmController && !disabled ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="control-release"
              disabled={busy}
              onClick={onRelease}
              className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              Release
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="control-hand-to"
              disabled={busy || eligibleHandTargets.length === 0}
              onClick={() => setHandOpen((v) => !v)}
              className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              Hand to…
            </Button>
          </>
        ) : null}

        {isOwner && !iAmController && !disabled ? (
          <>
            <Button
              type="button"
              size="sm"
              data-testid="take-control"
              disabled={busy}
              onClick={onTake}
              className="btn-section h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              Take control
            </Button>
            {showRevoke ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="control-revoke"
                disabled={busy}
                onClick={onRevoke}
                className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
              >
                Revoke
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="control-hand-to"
              disabled={busy || eligibleHandTargets.length === 0}
              onClick={() => setHandOpen((v) => !v)}
              className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              Hand to…
            </Button>
          </>
        ) : null}

        {(isPilot || isCoPilot) && !iAmController && !isGuest && !disabled ? (
          mode === "open" ? (
            <Button
              type="button"
              size="sm"
              data-testid="take-control"
              disabled={busy}
              onClick={onTake}
              className="btn-section h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              Take control
            </Button>
          ) : mode === "locked" ? (
            <span
              data-testid="control-locked-label"
              className="text-[12px] text-[var(--muted-foreground)]"
            >
              Locked by Owner
            </span>
          ) : myPending ? (
            <span className="flex items-center gap-2 text-[12px] text-[var(--muted-foreground)]">
              <span data-testid="control-waiting">
                Waiting… {countdown}s
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="control-cancel"
                disabled={busy}
                onClick={() => onCancel(myPending.id)}
                className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
              >
                Cancel
              </Button>
            </span>
          ) : cooldownSecs > 0 ? (
            <span
              data-testid="control-cooldown"
              className="text-[12px] text-[var(--muted-foreground)]"
            >
              Cooldown {cooldownSecs}s
            </span>
          ) : (
            <Button
              type="button"
              size="sm"
              data-testid="request-control"
              disabled={busy}
              onClick={onRequest}
              className="btn-section h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              Request control
            </Button>
          )
        ) : null}

        {showRevoke && isPilot && !isOwner && !disabled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="control-revoke"
            disabled={busy}
            onClick={onRevoke}
            className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
          >
            Revoke
          </Button>
        ) : null}

        {!isDriver && !isGuest ? (
          <button
            type="button"
            data-testid="why-cant-drive"
            onClick={onOpenRoles}
            className="text-[12px] text-[var(--muted-foreground)] underline hover:text-[var(--foreground)]"
          >
            Why can&apos;t I drive?
          </button>
        ) : null}

        {isOwner && !disabled ? (
          <select
            data-testid="control-mode-select"
            value={mode}
            disabled={busy}
            onChange={(e) => onModeChange(e.target.value as ControlMode)}
            className="h-7 rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] px-2 text-[12px] text-[var(--foreground)]"
            title="Control mode"
          >
            <option value="open">Open — instant take</option>
            <option value="request">Request — approve to drive</option>
            <option value="locked">Locked — Owner only</option>
          </select>
        ) : null}
      </div>

      {handOpen ? (
        <div
          data-testid="hand-to-menu"
          className="flex flex-wrap gap-1.5 rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[var(--surface)] p-2"
        >
          {eligibleHandTargets.map((m) => (
            <Button
              key={m.userId}
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setHandOpen(false);
                onHandTo(m.userId);
              }}
              className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
            >
              {displayName(m)} ({roleLabel(m.role)})
            </Button>
          ))}
        </div>
      ) : null}

      {pendingForMe.map((req) => (
        <ControlRequestBanner
          key={req.id}
          request={req}
          busy={busy}
          onRespond={onRespond}
        />
      ))}
    </div>
  );
}

function ControlRequestBanner({
  request,
  busy,
  onRespond,
}: {
  request: ControlState["pendingRequests"][number];
  busy: boolean;
  onRespond: (requestId: string, decision: "approve" | "deny") => void;
}) {
  const secs = useCountdown(request.expiresAt);
  const name = displayName({
    name: request.requesterName,
    userId: request.requesterUserId,
  });
  const role = request.requesterRole
    ? roleLabel(request.requesterRole)
    : "member";

  return (
    <div
      data-testid="control-request-banner"
      className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border-subtle)] bg-[#F7F5F0] px-3 py-2 text-[13px] text-[#141414]"
    >
      <span className="min-w-0 flex-1">
        <span className="font-medium">{name}</span>{" "}
        <span className="text-[#5C5A55]">({role})</span> requests control
        <span className="ml-2 font-mono text-[11px] text-[#5C5A55]">
          {secs}s
        </span>
      </span>
      <Button
        type="button"
        size="sm"
        data-testid="control-approve"
        disabled={busy}
        onClick={() => onRespond(request.id, "approve")}
        className="h-7 rounded-[var(--radius)] bg-[#E85D33] px-2.5 text-[12px] text-white hover:bg-[#E85D33]/90"
      >
        Approve
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="control-deny"
        disabled={busy}
        onClick={() => onRespond(request.id, "deny")}
        className="h-7 rounded-[var(--radius)] px-2.5 text-[12px]"
      >
        Deny
      </Button>
    </div>
  );
}

/** Composer gate helper text when viewer cannot send. */
export function ControlComposerHint({
  control,
  membership,
  onTake,
  onRequest,
}: {
  control: ControlState | null;
  membership: { role: string; userId?: string } | null;
  onTake: () => void;
  onRequest: () => void;
}) {
  if (!control?.controller || !membership) return null;
  if (control.controller.userId === membership.userId) return null;

  const role = membership.role;
  const isDriver = role === "owner" || role === "pilot" || role === "co_pilot";
  if (!isDriver) return null;

  const name = displayName(control.controller);
  const mode = control.mode;

  return (
    <p
      data-testid="composer-control-hint"
      className="mx-auto mt-2 w-full max-w-3xl px-1 text-[12px] text-[var(--muted-foreground)]"
    >
      {name} is driving —{" "}
      {mode === "open" ? (
        <button
          type="button"
          className="underline hover:text-[var(--foreground)]"
          onClick={onTake}
        >
          Take control
        </button>
      ) : mode === "locked" ? (
        <span>Locked by Owner</span>
      ) : (
        <button
          type="button"
          className="underline hover:text-[var(--foreground)]"
          onClick={onRequest}
        >
          Request control
        </button>
      )}
    </p>
  );
}
