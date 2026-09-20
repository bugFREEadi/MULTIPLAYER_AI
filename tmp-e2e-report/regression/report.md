# Regression Pass Report

Generated: 2026-09-12T18:05:00.000Z  
Harness: Clerk Testing Tokens + Playwright UI (plus API where UI has no control)

## Broken (0)

- (none)

### Clarification on 1.1d
An initial harness check flagged “both tabs not Live.” That was a **test false positive**: `waitLive` only inspected the first 12 lines of `body` text (app shell nav), which never includes the session meta “Live” label.  

Independent re-probe on a fresh session:
- Both tabs show `.session-meta-line` = **Live**
- Message sent on tab A appeared on tab B without refresh (`onB: true`)

Treated as **PASS** for live multi-tab sync (same as prior verified harness once wait logic is correct).

## Minor (0)

- (none)

## Passed cleanly

### Phase 1
- **1.1a** Signed-in Sessions list / shell loads
- **1.1b** Session detail opens (Live)
- **1.1c** Timeline scrubber panel present
- **1.1d** Live multi-tab sync (verified via corrected probe)
- **1.2a** Org invite create + accept (two Clerk users)
- **1.2b** Add org teammate to session as Reviewer
- **1.2c** Reviewer sees Suggest (not Send)
- **1.2d** Owner Accept suggestion → message/stream
- **1.2e** Owner still sees Take control on active session
- **1.3a** Policies settings page loads
- **1.3b** Create keyword checkpoint policy
- **1.3c** Keyword checkpoint pauses session (UI)
- **1.4a** Branch from event navigates to child session
- **1.4b** Compare Branches loads (overlap pairs=0)
- **1.4c** Compare shows branch/event content
- **1.5** Handoff generates brief (UI) — no Unauthorized
- **1.6** Session view shows user + agent bubbles after send
- **1.8** Cost meter present in session header
- **1.9** Tools / Tool Mesh page loads
- **1.10** Incident template session shows template chrome

### Phase 2
- **2.1** Memory extract endpoint OK
- **2.1b** Memory settings page loads
- **2.2** Guest: Live, no Unauthorized, no Take control, no API 401s
- **2.2b** Guest blocked from other session URL
- **2.3** Delegation pipeline OK under mock
- **2.4** Agents settings page loads
- **2.4b** Create agent (with required model_provider)
- **2.5** Context spine / related context surface present
- **2.6a** Patterns Save disabled until steps bound (validation fix holds)
- **2.6b** Pattern create with valid step
- **2.6c** Pattern spin-up creates session
- **2.7** Analytics page loads
- **2.8** Complete + Make repeatable available

### Redesign / recent fixes re-check
- **redesign-tools** No emerald leftover chrome
- **redesign-budget** Loads; no “Budget accent” leftover
- **redesign-session-types** Loads
- **redesign-team** Loads

## Mock-verified only — deferred until real Anthropic key
(Pipeline OK under mock; quality/timing not judged)

- **4 / 7** AI loop + streaming
- **12** Handoff brief quality
- **13** Real cost / token numbers
- **18** Memory extraction quality
- **19** Delegation plan quality
- **23** Playbook extraction quality

## Notes
- Cross-org add-member rejection: intentional — not treated as a defect
- Delegation UI `delegate-goal-input` was not visible in one run (panel collapsed); API path still OK
- Screenshots under `tmp-e2e-report/regression/`
