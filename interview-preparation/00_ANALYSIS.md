# Forensic analysis notes (internal)

Generated from the working tree on branch feature/power-user-phase-a. Verified against source, not README alone. Secrets are intentionally omitted.

## Inventory

- 333 TypeScript/TSX files under src/
- 95 API route.ts files
- 29 Drizzle SQL migrations (0000–0028)
- 22 Playwright specs
- No GitHub Actions, no Dockerfile, no CI workflow
- .vercel/project.json exists (project linked; deployment status not verified from runtime)
- Dependencies: Next.js 16.3, React 19, Clerk, Drizzle, postgres.js, Redis (ioredis), Inngest, Vercel AI SDK + Anthropic, Tailwind 4, shadcn/Base UI

## Implemented vs schema-only

Phase 3 product features that exist in code: activity inbox, Ask, Linear/Slack/Notion connectors.

SQL tables 0022–0027 exist locally but have NO Drizzle schema exports and NO product code: user_notifications, user_notification_keywords, user_notification_mutes, org_user_groups, org_user_group_members, user_saved_items, session_pins, org_standup_schedules, org_standup_runs. These are Phase 4 schema, not features.

## Mock vs live

MOCK_AI_RESPONSES !== "false" is the default. Live Anthropic exists for agent turns, handoff, Ask answers, and optional playbook extract. Memory extraction and manager decompose throw 501 when mock is off. Embeddings always use the lexical mock.

## Security findings (code-backed)

- ALLOW_DEV_AUTH has no NODE_ENV production guard
- Several org mutation routes check membership, not Owner/Admin
- GitHub connect/callback/disconnect and tool permission PATCH are not Owner/Admin gated; newer connector routes are
- MessageText: no dangerouslySetInnerHTML, no rehype-raw
- session_events: application insert-only; no DB trigger
- RLS enabled in 0000 with no policies; app uses its own DB role, not Postgres RLS for authorization
