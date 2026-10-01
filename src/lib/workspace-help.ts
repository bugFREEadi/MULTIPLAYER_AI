/**
 * Single source for who-can-see-a-session help.
 * Part 3 of the org prompt must reuse this file, not a second glossary.
 */

export const SESSION_LIST_ACCESS_NOTE =
  "Team Owners and Admins can see every team session. Members see sessions shared with the team or with them.";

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
