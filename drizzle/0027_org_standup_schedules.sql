-- Standup bot schedule (org Owner only, default off) and its run ledger.
-- Enabling, disabling, and each run also write to org_audit_events.
-- No changes to existing tables.
--
-- The schedule row is settings: CASCADE with the org.
-- The run ledger is audit-like: RESTRICT, so an org with recorded runs cannot
-- be deleted out from under them.

CREATE TABLE IF NOT EXISTS "org_standup_schedules" (
  -- One schedule per org.
  "org_id" uuid PRIMARY KEY REFERENCES "orgs"("id") ON DELETE CASCADE,
  -- Owner's toggle. Default off. The app refuses to set true while
  -- MOCK_AI_RESPONSES is on.
  "enabled" boolean NOT NULL DEFAULT false,
  -- Weekdays (Mon–Fri) at this local time in this IANA timezone.
  "run_time" time NOT NULL DEFAULT '09:30',
  "timezone" text NOT NULL DEFAULT 'UTC',
  -- Kill switch: when set, nothing runs regardless of "enabled" until cleared.
  "killed_at" timestamptz,
  "killed_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "kill_reason" text,
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "org_standup_schedules_timezone_check"
    CHECK (char_length("timezone") BETWEEN 1 AND 64),
  CONSTRAINT "org_standup_schedules_kill_reason_check"
    CHECK ("kill_reason" IS NULL OR char_length("kill_reason") <= 280)
);

-- Which orgs the scheduler has to look at.
CREATE INDEX IF NOT EXISTS "org_standup_schedules_enabled_idx"
  ON "org_standup_schedules" ("enabled")
  WHERE "enabled" = true AND "killed_at" IS NULL;

CREATE TABLE IF NOT EXISTS "org_standup_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE RESTRICT,
  -- Calendar day in the schedule's timezone. One run per org per day is a
  -- database rule via the unique constraint below, so a retried job cannot
  -- start a second standup.
  "run_on" date NOT NULL,
  "status" text NOT NULL,
  -- The dedicated Standup session, when one was created.
  "session_id" uuid REFERENCES "sessions"("id") ON DELETE SET NULL,
  "started_at" timestamptz NOT NULL DEFAULT now(),
  "finished_at" timestamptz,
  "error" text,
  CONSTRAINT "org_standup_runs_status_check"
    CHECK ("status" IN ('started', 'completed', 'skipped_soft_lock', 'skipped_disabled', 'skipped_killed', 'failed')),
  CONSTRAINT "org_standup_runs_error_check"
    CHECK ("error" IS NULL OR char_length("error") <= 1000),
  CONSTRAINT "org_standup_runs_org_day_unique" UNIQUE ("org_id", "run_on")
);

CREATE INDEX IF NOT EXISTS "org_standup_runs_org_started_idx"
  ON "org_standup_runs" ("org_id", "started_at" DESC);
