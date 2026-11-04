-- Org user groups for @group mentions. Managed by org Owner/Admin; changes
-- are recorded in the existing org_audit_events table (not here).
-- A mention never grants access; notifications go only to group members who
-- already hold a seat, decided by the shared access function in the app.
-- No changes to existing tables.
--
-- Caps (app-enforced, counted inside the same transaction as the insert with
-- the group or org row locked): 50 groups per org, 200 members per group.

CREATE TABLE IF NOT EXISTS "org_user_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- Worthless without the org: CASCADE.
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  -- Mention handle, e.g. @design. Lower-case, 2..32 chars, letters digits _ -.
  "handle" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "org_user_groups_handle_check"
    CHECK ("handle" ~ '^[a-z0-9][a-z0-9_-]{1,31}$'),
  CONSTRAINT "org_user_groups_name_check"
    CHECK (char_length(btrim("name")) BETWEEN 1 AND 80),
  CONSTRAINT "org_user_groups_description_check"
    CHECK ("description" IS NULL OR char_length("description") <= 280),
  CONSTRAINT "org_user_groups_org_handle_unique" UNIQUE ("org_id", "handle"),
  -- Lets the members table reference (group, org) as a pair so a member row
  -- can never point at a group in a different org.
  CONSTRAINT "org_user_groups_id_org_unique" UNIQUE ("id", "org_id")
);

CREATE INDEX IF NOT EXISTS "org_user_groups_org_idx"
  ON "org_user_groups" ("org_id", "name");

CREATE TABLE IF NOT EXISTS "org_user_group_members" (
  "group_id" uuid NOT NULL,
  "org_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "added_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "added_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("group_id", "user_id"),
  -- Group and org must agree. Deleting the group removes its members.
  CONSTRAINT "org_user_group_members_group_fk"
    FOREIGN KEY ("group_id", "org_id")
    REFERENCES "org_user_groups"("id", "org_id") ON DELETE CASCADE,
  -- A member must belong to the org. Leaving the org (org_memberships row
  -- deleted) removes them from every group in it. This is org-membership
  -- integrity, not the session access rule.
  CONSTRAINT "org_user_group_members_membership_fk"
    FOREIGN KEY ("org_id", "user_id")
    REFERENCES "org_memberships"("org_id", "user_id") ON DELETE CASCADE
);

-- "Which groups is this user in" for autocomplete and mention fan-out.
CREATE INDEX IF NOT EXISTS "org_user_group_members_user_idx"
  ON "org_user_group_members" ("org_id", "user_id");
