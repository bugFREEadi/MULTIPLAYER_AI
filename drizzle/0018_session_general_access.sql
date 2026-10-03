ALTER TABLE "orgs" ADD COLUMN IF NOT EXISTS "default_session_visibility" text DEFAULT 'team' NOT NULL;
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "general_access" text DEFAULT 'private' NOT NULL;
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "team_access_role" text DEFAULT 'observer' NOT NULL;

-- First apply: the column default already stores private for existing rows.
-- A later run must not force team (or any other chosen value) back to private.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sessions'
      AND column_name = 'general_access'
  ) AND EXISTS (
    SELECT 1 FROM "sessions" WHERE "general_access" IS DISTINCT FROM 'private'
  ) THEN
    NULL;
  ELSE
    UPDATE "sessions"
    SET "general_access" = 'private'
    WHERE "general_access" IS DISTINCT FROM 'private';
  END IF;
END $$;

-- Fill only missing or unrecognized roles. observer and reviewer stay as stored.
UPDATE "sessions" SET "team_access_role" = 'observer' WHERE "team_access_role" IS NULL OR "team_access_role" NOT IN ('observer', 'reviewer');

CREATE TABLE IF NOT EXISTS "session_access_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "session_id" uuid NOT NULL REFERENCES "sessions"("id"),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "requested_role" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "resolved_by" uuid REFERENCES "users"("id"),
  "created_at" timestamp with time zone DEFAULT now(),
  "resolved_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "session_access_requests_session_status_idx"
  ON "session_access_requests" ("session_id", "status");
CREATE INDEX IF NOT EXISTS "session_access_requests_user_idx"
  ON "session_access_requests" ("user_id", "session_id");
