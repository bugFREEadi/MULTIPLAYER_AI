-- Team-admin views and audit-CSV exports of sessions they can see without a seat.
-- Not part of session_events, and not part of the session audit CSV.
-- No changes to existing tables.

CREATE TABLE IF NOT EXISTS "admin_session_views" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "orgs"("id"),
  "session_id" uuid NOT NULL REFERENCES "sessions"("id"),
  "viewer_user_id" uuid NOT NULL REFERENCES "users"("id"),
  "action" text NOT NULL,
  "viewed_on" date NOT NULL,
  "occurred_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "admin_session_views_action_check"
    CHECK ("action" IN ('view', 'export'))
);

-- One view per admin per session per UTC day. Exports are not deduplicated.
CREATE UNIQUE INDEX IF NOT EXISTS "admin_session_views_one_view_per_day"
  ON "admin_session_views" ("session_id", "viewer_user_id", "viewed_on")
  WHERE "action" = 'view';

CREATE INDEX IF NOT EXISTS "admin_session_views_org_occurred_at_idx"
  ON "admin_session_views" ("org_id", "occurred_at" DESC);
