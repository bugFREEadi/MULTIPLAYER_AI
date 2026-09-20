ALTER TABLE "users" ADD COLUMN "onboarding_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarding_step" text;--> statement-breakpoint
-- Existing org members are treated as already onboarded (Increment 1 gate).
UPDATE "users"
SET
  "onboarding_completed_at" = COALESCE("created_at", now()),
  "onboarding_step" = 'done'
WHERE "org_id" IS NOT NULL
  AND "onboarding_completed_at" IS NULL;
