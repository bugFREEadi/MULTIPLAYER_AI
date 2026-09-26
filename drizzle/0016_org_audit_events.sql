-- Org audit events + Part 2 organization settings
CREATE TABLE IF NOT EXISTS "org_audit_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL,
  "actor_user_id" uuid,
  "action" text NOT NULL,
  "target_user_id" uuid,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamptz DEFAULT now()
);

DO $$ BEGIN
  ALTER TABLE "org_audit_events" ADD CONSTRAINT "org_audit_events_org_id_orgs_id_fk"
    FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "org_audit_events" ADD CONSTRAINT "org_audit_events_actor_user_id_users_id_fk"
    FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "org_audit_events" ADD CONSTRAINT "org_audit_events_target_user_id_users_id_fk"
    FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "org_audit_events_org_id_created_at_idx"
  ON "org_audit_events" USING btree ("org_id","created_at");
