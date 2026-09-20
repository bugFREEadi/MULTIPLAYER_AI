# E2E Pass Report

Generated: 2026-09-12T00:49:46.017Z
Signed-in UI: true
Issues: 2

## Issues

### 1. [broken] Create pattern failed
- **Feature:** 17-patterns
- **Page:** /settings/patterns
- **Did:** POST /api/org/patterns
- **Happened:** 400 {"error":"steps[0] needs agent_id, role, and/or checkpoint_policy_id"}
- **Expected:** 201 pattern

### 2. [broken] Guest UI hit 5xx
- **Feature:** 15-guest-ui
- **Page:** http://localhost:3000/guest/s/67b39c65-42eb-4700-864e-75cc66749f8b
- **Did:** Browsed guest invite flow
- **Happened:** {"status":500,"url":"http://localhost:3000/api/guest/redeem/mIDNZznk4plc8uK_skDLfkUL2QoRjo-I003enwKytVE","method":"POST"}
- **Expected:** No 5xx

## Notes
- Clerk Testing Token acquired via clerkSetup()
- Created Clerk test user user_3JCntH9zoxrlB8Bck3lBoi6XwJ5
- Clerk UI sign-in succeeded (e2e.pass.1789174128860+clerk_test@example.com)
- Running signed-in UI subset
- Signed-in session url=http://localhost:3000/sessions
- Handoff button not present after new session (may need events first)
- Starting API feature matrix (real server + DB + mock AI)
- API session 67b39c65-42eb-4700-864e-75cc66749f8b
- Stream status 200
- User + agent events present
- Cross-org add-member correctly rejected (intentional org-scoped membership) — not a bug
- Reviewer correctly blocked from user_message
- Reviewer suggestion skipped — cross-org member was never added (expected)
- Take control skipped — cross-org member was never added (expected)
- Checkpoint policy created
- Checkpoint raised / paused
- Owner approve checkpoint OK (or already resolved)
- Branch 838e9717-358c-447d-afc0-47c82426d43d
- Branch isolation OK
- Handoff API OK under ALLOW_DEV_AUTH
- Cost payload keys=sessionId,costUsd,costUsdFormatted spend=0.007552
- Tools OK keys=tools,available
- Template incident_response OK
- Template architecture_decision OK
- Agent 52d79ce4-257e-4335-aaee-526844516073
- Agent detail status 200
- Memory extract OK {"inserted":[{"id":"b14b6c2e-0da3-424a-bac0-77ec4627f958","orgId":"2dd981bd-632e-437d-a39d-96a3b75ce78e","scope":"compan
- Memory fact curated
- Delegation nodes=3
- Guest invitePath /guest/invite/mIDNZznk4plc8uK_skDLfkUL2QoRjo-I003enwKytVE
- Context spine related_context=true (github may be disconnected)
- Playbook extract OK
- Analytics keys=analytics
- /api/org/budget → 200
- /api/org/session-templates → 200
- /api/org/invites → 200
- Guest UI url=http://localhost:3000/guest/s/67b39c65-42eb-4700-864e-75cc66749f8b textLen=3174
- Compare page loaded url=http://localhost:3000/sessions/compare?left=67b39c65-42eb-4700-864e-75cc66749f8b&right=838e9717-358c-447d-afc0-47c82426d43d
- Compare visual overlap card pairs=0
- Compare Branches: no heavy visual overlap detected
- Team settings reachable while signed in
- No Next.js Issues badge visible on /sign-in in this headless run
- Guest Next.js Dev Tools menu items: all: initial; | direction: ltr; | } | * Bootstrap Reboot v4.4.1 (https://getbootstrap.com/) | * Copyright 2011-2019 The Bootstrap Authors | * Copyright 2011-2019 Twitter, Inc. | * Licensed under MIT (https://github.com/twbs/bootstrap/blob/master/LICENSE) | */ | *, | *::before, | *::after { | box-sizing: border-box; | } | font-family: sans-serif; | line-height: 1.15; | -webkit-text-size-adjust: 100%; | -webkit-tap-highlight-color: rgba(0, 0, 0, 0); | } | article, | aside,