-- Per-user keyword alerts (off by default: no rows means no alerts) and the
-- per-session mute that goes with them.
-- View-state only. Not part of session_events, not part of the audit CSV.
-- No changes to existing tables.
--
-- Cap (database-enforced): at most 20 keywords per user. Each keyword takes a
-- slot 1..20 and (user_id, slot) is unique, so a 21st insert fails.
-- Matching is whole-word, case-insensitive, done in the app after the event
-- commits; keywords are stored lower-cased and trimmed.

CREATE TABLE IF NOT EXISTS "user_notification_keywords" (
  -- Worthless without the user: CASCADE.
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "slot" smallint NOT NULL,
  "keyword" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "slot"),
  CONSTRAINT "user_notification_keywords_slot_check"
    CHECK ("slot" BETWEEN 1 AND 20),
  CONSTRAINT "user_notification_keywords_keyword_check"
    CHECK (
      char_length("keyword") BETWEEN 2 AND 64
      AND "keyword" = lower(btrim("keyword"))
    ),
  CONSTRAINT "user_notification_keywords_user_keyword_unique"
    UNIQUE ("user_id", "keyword")
);

-- A muted session sends that user no keyword notifications.
CREATE TABLE IF NOT EXISTS "user_notification_mutes" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "session_id" uuid NOT NULL REFERENCES "sessions"("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "session_id")
);

-- The matcher runs per committed event: "who has keywords and is not muted here".
CREATE INDEX IF NOT EXISTS "user_notification_mutes_session_idx"
  ON "user_notification_mutes" ("session_id");
