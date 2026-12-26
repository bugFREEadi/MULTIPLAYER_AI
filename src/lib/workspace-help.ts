/**
 * Single source for who-can-see-a-session help.
 * Part 3 of the org prompt must reuse this file, not a second glossary.
 */

export const SESSION_LIST_ACCESS_NOTE =
  "Team Owners and Admins can see every team session. Members see sessions shared with the team or with them.";

export const TEAM_ADMIN_VIEW_NOTE =
  "Team Owners and Admins can also view this session.";

export const TEAM_ADMIN_RECORDED_NOTE =
  "Your views and exports of this session are recorded.";

export const ADMIN_VIEWS_RECORDED =
  "Team Owner and Admin views of a session are recorded.";

export const PERSONAL_SHARE_NOTE =
  "Personal sessions are just you. Move work into a team to share with members.";

export const FIGMA_ANALOGY = [
  { figma: "Drafts", here: "Personal" },
  { figma: "Team", here: "Team" },
  { figma: "File", here: "Session" },
  { figma: "Anyone in the team can view", here: "Everyone in the Team" },
  { figma: "Admins see all files", here: "Team Owner and Admin see all sessions" },
  { figma: "Guest", here: "Guest link" },
] as const;

export const TWO_LAYERS = [
  {
    layer: "Team role",
    decides: "Who can manage the team, invite people, and see every session",
    values: "Owner, Admin, Member",
  },
  {
    layer: "Session role",
    decides: "Who can drive, suggest, approve, or only watch this session",
    values: "Owner, Pilot, Co-Pilot, Reviewer, Observer, Auditor",
  },
] as const;

export const WHO_CAN_SEE = [
  {
    who: "Session members",
    private: "Their role",
    team: "Their role",
  },
  {
    who: "Team Owner / Admin",
    private: "Can view, can join",
    team: "Can view, can join",
  },
  {
    who: "Team Member (not invited)",
    private: "Can request access",
    team: "Observer or Reviewer (session setting)",
  },
  {
    who: "Guest with link",
    private: "Their role",
    team: "Their role",
  },
  {
    who: "Anyone else",
    private: "Not found",
    team: "Not found",
  },
] as const;

export const ACCESS_FAQ = [
  {
    q: "I'm Team Owner — why can't I drive?",
    a: "You can see everything, but driving needs a session role. Click Join session.",
  },
  {
    q: "Are admin views recorded?",
    a: "Team Owner and Admin views of a session are recorded.",
  },
  {
    q: "Session Owner vs Team Owner?",
    a: "The session Owner is accountable for one session. The Team Owner manages the team and can see every session.",
  },
  {
    q: "I'm a freelancer",
    a: "Use Personal and invite clients as guests, or join the client's team if they invite you.",
  },
  {
    q: "Why can't I add someone?",
    a: "They must be in this team first. In Personal, use a guest link.",
  },
] as const;

export function myAccessLabel(source: string | null | undefined, role: string | null | undefined) {
  if (source === "team_admin") return "View · Team Admin";
  if (source === "team") {
    return role === "reviewer" ? "Can suggest · via team" : "View only · via team";
  }
  const labels: Record<string, string> = {
    owner: "Owner",
    pilot: "Pilot",
    co_pilot: "Co-Pilot",
    reviewer: "Reviewer",
    observer: "Observer",
    auditor: "Auditor",
  };
  if (!role) return "No access";
  return labels[role] ?? role;
}

export const PERSONAL_WORKSPACE =
  "Your private space. Always exists, only you. Ideal for solo or freelance work. You can still invite an outside guest into a single session with a link.";

export const TEAM_ORGANIZATION =
  "A shared workspace for a company or team. Members see the team's sessions they're added to, share policies, analytics, and memory. You can belong to many teams and switch at the top of the sidebar.";

export const SESSION_ROLES_NOTE =
  "Owner, Pilot, Co-Pilot, Reviewer, Observer, Auditor. See the matrix below. Your team role does not give you a session role automatically: you get a session role when you create the session (Owner) or someone adds you.";

export const GUEST_NOTE =
  "An outside person (client, partner, freelancer you hire) invited to one session via a magic link. No account needed, never a team member, can't see anything else.";

export const GUEST_HELPER =
  "Guests see only this session and never join your organization.";

export const PERSONAL_SESSION_SHARE =
  "Personal workspace — invite an outside guest with a link, or move work into a team.";

export const ADD_MEMBER_EMPTY =
  "No other members yet — invite people from Team settings.";

export const ORG_ROLE_TABLE = [
  { action: "Rename team", owner: "Yes", admin: "Yes", member: "No" },
  { action: "Invite members", owner: "Yes", admin: "Yes", member: "No" },
  { action: "Change team roles", owner: "Yes", admin: "Members only", member: "No" },
  { action: "Remove members", owner: "Yes", admin: "Members only", member: "No" },
  { action: "Transfer ownership", owner: "Yes", admin: "No", member: "No" },
  { action: "Leave", owner: "After transfer", admin: "Yes", member: "Yes" },
] as const;

export const WORKSPACE_FAQ = [
  {
    q: "I'm a freelancer — which do I use?",
    a: "Personal workspace; invite clients as guests, or join the client's team if they invite you.",
  },
  {
    q: "I'm Team Owner — why can't I drive?",
    a: "You can see every team session, but driving needs a session role. Click Join session.",
  },
  {
    q: "Why can't I add someone to my session?",
    a: "They must be a member of this team first. In Personal, use a guest link.",
  },
  {
    q: "Session Owner vs Team Owner?",
    a: "Session Owner is accountable for one session. Team Owner manages the team and can see every session.",
  },
] as const;

/** Send blocks that exist in this codebase. Archived and read-only branches do not. */
export const SEND_BLOCK_REASONS = [
  {
    code: "not_controller",
    exists: true,
    ownerFacing: true,
    ownerFaq:
      "Someone else is driving → Take control (instant for Owner in every mode).",
  },
  {
    code: "paused_checkpoint",
    exists: true,
    ownerFacing: true,
    ownerFaq:
      "Session paused on a checkpoint → nobody can send until it's resolved; the Owner can resolve only if the policy's required role is Owner.",
  },
  {
    code: "agent_running",
    exists: true,
    ownerFacing: true,
    ownerFaq:
      "Agent is still responding — the composer stays disabled until the stream finishes.",
  },
  {
    code: "replay_mode",
    exists: true,
    ownerFacing: true,
    ownerFaq: "You're viewing a past moment in replay.",
  },
  {
    code: "budget_exceeded",
    exists: true,
    ownerFacing: true,
    ownerFaq: "Budget limit reached.",
  },
  {
    code: "role_cannot_send",
    exists: true,
    ownerFacing: false,
    ownerFaq:
      "Your session role cannot send (Reviewer uses Suggest; Observer, Auditor, and view-only guests are view only).",
  },
  {
    code: "not_member",
    exists: true,
    ownerFacing: true,
    ownerFaq: "You were removed from the team.",
  },
] as const;

export type SendBlockCode = (typeof SEND_BLOCK_REASONS)[number]["code"];
