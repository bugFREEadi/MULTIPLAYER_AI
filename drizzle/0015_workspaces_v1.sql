-- Workspaces v1: Personal + Team organizations via org_memberships
-- Does NOT delete orgs/sessions. Does NOT touch Clerk Organizations.

ALTER TABLE "orgs" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'personal' NOT NULL;
ALTER TABLE "orgs" ADD COLUMN IF NOT EXISTS "created_by" uuid;

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "active_org_id" uuid;

CREATE TABLE IF NOT EXISTS "org_memberships" (
  "org_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "org_role" text DEFAULT 'member' NOT NULL,
  "joined_at" timestamptz DEFAULT now(),
  CONSTRAINT "org_memberships_org_id_user_id_pk" PRIMARY KEY("org_id","user_id")
);

DO $$ BEGIN
  ALTER TABLE "org_memberships" ADD CONSTRAINT "org_memberships_org_id_orgs_id_fk"
    FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "org_memberships" ADD CONSTRAINT "org_memberships_user_id_users_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "orgs" ADD CONSTRAINT "orgs_created_by_users_id_fk"
    FOREIGN KEY ("created_by") REFERENCES "public"."users"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "users" ADD CONSTRAINT "users_active_org_id_orgs_id_fk"
    FOREIGN KEY ("active_org_id") REFERENCES "public"."orgs"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "org_memberships_user_id_idx" ON "org_memberships" USING btree ("user_id");
