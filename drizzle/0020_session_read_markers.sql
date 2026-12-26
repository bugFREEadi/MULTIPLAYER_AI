-- Per-user read cursor. Not part of session_events, and not part of the session audit CSV.
-- A missing row means no unread badge.
-- No changes to existing tables.
CREATE TABLE IF NOT EXISTS "session_read_markers" (
  "session_id" uuid NOT NULL REFERENCES "sessions"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "last_read_seq" integer NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("session_id", "user_id"),
  CONSTRAINT "session_read_markers_last_read_seq_check"
    CHECK ("last_read_seq" >= 0)
);
CREATE INDEX IF NOT EXISTS "session_read_markers_user_id_idx"
  ON "session_read_markers" ("user_id");
