-- Save for later and reminders on a message (one table).
-- View-state only. Not part of session_events, not part of the audit CSV.
-- No changes to existing tables.
--
-- Due reminders are computed when reading (remind_at <= now()), so there is
-- no worker. Items for sessions the user can no longer view are hidden by the
-- shared access function at read time, never by SQL here.
--
-- Cap (app-enforced, counted inside the insert transaction): 500 per user.
-- remind_at must be in the future at save time (app-enforced).

CREATE TABLE IF NOT EXISTS "user_saved_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- Worthless without the user: CASCADE.
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  -- Denormalised for the seat filter and the inbox join. Must match the
  -- event's session (app-enforced; session_events is not altered to add the
  -- pair index a composite FK would need).
  "session_id" uuid NOT NULL REFERENCES "sessions"("id") ON DELETE CASCADE,
  "event_id" uuid NOT NULL REFERENCES "session_events"("id") ON DELETE CASCADE,
  -- Null = saved only. Set = reminder, stored in UTC.
  "remind_at" timestamptz,
  -- Set when the user clears a due reminder; the item stays saved.
  "reminder_dismissed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  -- One saved row per message per user; "Remind me" on a saved item updates it.
  CONSTRAINT "user_saved_items_user_event_unique" UNIQUE ("user_id", "event_id"),
  CONSTRAINT "user_saved_items_dismiss_check"
    CHECK ("reminder_dismissed_at" IS NULL OR "remind_at" IS NOT NULL)
);

-- Saved list, newest first.
CREATE INDEX IF NOT EXISTS "user_saved_items_user_created_idx"
  ON "user_saved_items" ("user_id", "created_at" DESC);

-- Due reminders: remind_at <= now() and not dismissed.
CREATE INDEX IF NOT EXISTS "user_saved_items_user_due_idx"
  ON "user_saved_items" ("user_id", "remind_at")
  WHERE "remind_at" IS NOT NULL AND "reminder_dismissed_at" IS NULL;

-- Removing rows for a session when a seat is dropped.
CREATE INDEX IF NOT EXISTS "user_saved_items_session_idx"
  ON "user_saved_items" ("session_id");
