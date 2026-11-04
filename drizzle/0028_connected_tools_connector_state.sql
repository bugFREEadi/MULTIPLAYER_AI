-- Connector settings and health for Linear, Slack (outbound only), and Notion
-- (read-only), on the existing connected_tools table.
-- Tokens stay in the existing encrypted auth_config envelope. These columns
-- hold only non-secret settings and error state.
-- Additive: new nullable-or-defaulted columns only. No existing column is
-- changed, no data is rewritten (a default on ADD COLUMN is stored as table
-- metadata in Postgres 11+, not applied row by row).

-- Non-secret per-connector settings chosen by an org admin:
--   linear: { "team_id": "...", "team_name": "..." }
--   slack:  { "channel_id": "...", "channel_name": "...", "include_session_title": false }
--   notion: {}   (read-only search over pages shared with the integration)
ALTER TABLE "connected_tools"
  ADD COLUMN IF NOT EXISTS "settings" jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Scopes actually granted at connect time, for the settings page and audits.
ALTER TABLE "connected_tools"
  ADD COLUMN IF NOT EXISTS "granted_scopes" text[];

-- Last failure from the remote API, shown in the settings page.
ALTER TABLE "connected_tools"
  ADD COLUMN IF NOT EXISTS "last_error" text;

ALTER TABLE "connected_tools"
  ADD COLUMN IF NOT EXISTS "last_error_at" timestamptz;

-- Remote rate limit: no calls until this time.
ALTER TABLE "connected_tools"
  ADD COLUMN IF NOT EXISTS "rate_limited_until" timestamptz;

-- Set when the remote token was revoked (by us or by the provider).
ALTER TABLE "connected_tools"
  ADD COLUMN IF NOT EXISTS "revoked_at" timestamptz;

-- Not a column change: a separate, idempotently added table constraint.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'connected_tools_last_error_length_check'
  ) THEN
    ALTER TABLE "connected_tools"
      ADD CONSTRAINT "connected_tools_last_error_length_check"
      CHECK ("last_error" IS NULL OR char_length("last_error") <= 1000);
  END IF;
END $$;
