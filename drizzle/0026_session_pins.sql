-- Pinned events, shown in a strip above the timeline.
-- The pin row is current state. The record of who pinned or unpinned what is
-- the pin_added / pin_removed event appended to session_events in the same
-- transaction by the existing append helper. Pinning never alters, hides, or
-- reorders the event. session_events gets no new columns.
-- No changes to existing tables.
--
-- Cap (database-enforced): at most 5 pins per session. Each pin takes a slot
-- 1..5 and (session_id, slot) is unique, so a 6th insert fails.
-- Owner/Pilot only and "not on completed sessions" are permission checks in
-- the app (requireSessionPermission), not SQL.

CREATE TABLE IF NOT EXISTS "session_pins" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- Worthless without the session: CASCADE.
  "session_id" uuid NOT NULL REFERENCES "sessions"("id") ON DELETE CASCADE,
  "event_id" uuid NOT NULL REFERENCES "session_events"("id") ON DELETE CASCADE,
  "slot" smallint NOT NULL,
  -- The event log keeps the actor; SET NULL so a pin outlives the account.
  "pinned_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "pinned_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "session_pins_slot_check" CHECK ("slot" BETWEEN 1 AND 5),
  CONSTRAINT "session_pins_session_slot_unique" UNIQUE ("session_id", "slot"),
  -- An event is pinned at most once.
  CONSTRAINT "session_pins_session_event_unique" UNIQUE ("session_id", "event_id")
);

-- Unpinning deletes the row (own table) and appends pin_removed.
