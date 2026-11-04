-- In-app notifications: mentions, keyword hits, connector notices.
-- View-state only. Not part of session_events, not part of the audit CSV.
-- No changes to existing tables.
--
-- A row never stores message text. The inbox resolves the excerpt at read
-- time from session_events through the shared access function, so losing a
-- seat later also hides the excerpt. Rows for sessions the reader can no
-- longer view are filtered out by that same function, never by SQL here.
--
-- Caps (app-enforced, see SLACK_PARITY_PROGRESS.md): at most 100 unread per
-- user. On the 101st unread insert the oldest unread row is marked read.

CREATE TABLE IF NOT EXISTS "user_notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- Recipient. Worthless without the user: CASCADE.
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  -- Workspace the notice belongs to; the inbox is per workspace. CASCADE.
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  -- Null only for connector notices that are about the workspace, not a session.
  "session_id" uuid REFERENCES "sessions"("id") ON DELETE CASCADE,
  -- The event that caused it (mention or keyword hit). session_events rows are
  -- never deleted; CASCADE is declared for completeness only.
  "event_id" uuid REFERENCES "session_events"("id") ON DELETE CASCADE,
  -- Who mentioned the recipient. Kept if that account disappears: SET NULL.
  "actor_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  -- Matched keyword (kind = 'keyword'), stored lower-cased.
  "keyword" text,
  -- Connector notices only: tool name and a short code. Never message text.
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Keyword dedupe: one per user per session per keyword per 10-minute bucket.
  "dedupe_key" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "read_at" timestamptz,
  CONSTRAINT "user_notifications_kind_check"
    CHECK ("kind" IN ('mention', 'keyword', 'connector')),
  CONSTRAINT "user_notifications_keyword_length_check"
    CHECK ("keyword" IS NULL OR char_length("keyword") BETWEEN 1 AND 64),
  CONSTRAINT "user_notifications_session_kinds_check"
    CHECK ("kind" = 'connector' OR ("session_id" IS NOT NULL AND "event_id" IS NOT NULL)),
  CONSTRAINT "user_notifications_keyword_kind_check"
    CHECK ("kind" <> 'keyword' OR ("keyword" IS NOT NULL AND "dedupe_key" IS NOT NULL))
);

-- Inbox: unread first, newest first.
CREATE INDEX IF NOT EXISTS "user_notifications_user_unread_idx"
  ON "user_notifications" ("user_id", "created_at" DESC)
  WHERE "read_at" IS NULL;

CREATE INDEX IF NOT EXISTS "user_notifications_user_created_idx"
  ON "user_notifications" ("user_id", "org_id", "created_at" DESC);

-- Dedupe is a hard rule in the database, not a best-effort check.
CREATE UNIQUE INDEX IF NOT EXISTS "user_notifications_dedupe_key_unique"
  ON "user_notifications" ("user_id", "dedupe_key")
  WHERE "dedupe_key" IS NOT NULL;

-- Removing rows for a session when a seat is dropped, and session lookups.
CREATE INDEX IF NOT EXISTS "user_notifications_session_idx"
  ON "user_notifications" ("session_id")
  WHERE "session_id" IS NOT NULL;
