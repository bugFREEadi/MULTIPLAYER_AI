# Gap-close verification

Generated from `scripts/verify-gaps.mjs` + diagnostic re-run.

## 1. Live multi-tab sync

**Verdict: product OK — prior failure was test harness, not a redesign regression.**

Root causes of the earlier “not confirmed”:
1. Wrong composer locator: UI uses `<Input type="text">`, not `textarea`.
2. Sent the message while tab B was still on **Connecting…** (20s wait too short under dual-tab load). Tab B had not finished history bootstrap / live subscribe yet.

Re-run with corrected locator + wait-until-both-Live-then-send:
- `liveA=true`, `liveB=true`
- `onA=true`, `onB=true` (second tab received the new message via live channel)
- Both tabs opened `/live` SSE successfully; Redis is up (`PONG`)

`scripts/e2e-manual-pass.mjs` multi-tab section updated accordingly.

## 2. Two-account Team invite → Reviewer suggest

**Verdict: PASS (Feature 1.2 closed with two real Clerk users).**

Flow exercised:
1. Owner + Reviewer created via Clerk Backend API + Testing Tokens / `clerk.signIn`
2. Owner `POST /api/org/invites` for reviewer email
3. Reviewer accepted org invite (`POST /api/org-invites/:token` → 200, joined owner org)
4. Owner added reviewer to session by email as `reviewer` (201)
5. Reviewer UI submit label = **Suggest** (not Send)
6. Reviewer posted suggestion; owner **Accept** worked; stream acknowledged

## 3. Pattern-create noise

**Both:** bad test fixture **and** a minor UI gap.

| Layer | Finding |
|-------|---------|
| Test fixture | E2E posted `steps:[{type,content}]` — invalid. Fixture fixed to `steps:[{role:"pilot",label:...}]`. |
| UI gap (minor, do not fix yet) | Patterns settings allows Create with agent=None, role=None, policy=None; API correctly 400s. UI should disable submit until each step has ≥1 of those fields. |

### New minor issue (track only)
- **Patterns create form**: no client-side validation that a step has `agent_id` / `role` / `checkpoint_policy_id` before submit; empty steps rely on API error text.
