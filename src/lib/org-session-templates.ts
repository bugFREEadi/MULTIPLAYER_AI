import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orgSessionTemplates } from "@/db/schema";
import { AuthError } from "@/lib/auth-error";
import { appendSessionEvent } from "@/lib/sessions/events";

export type OrgSessionTemplateRow = typeof orgSessionTemplates.$inferSelect;

export type OrgTemplateFieldDef = {
  key: string;
  label: string;
  type: "text" | "list" | "checkbox";
};

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 64);
}

function validateFields(fields: unknown): OrgTemplateFieldDef[] {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new AuthError("fields must be a non-empty array", 400);
  }
  if (fields.length > 12) {
    throw new AuthError("At most 12 fields per session type", 400);
  }
  const seen = new Set<string>();
  const out: OrgTemplateFieldDef[] = [];
  for (const raw of fields) {
    if (!raw || typeof raw !== "object") {
      throw new AuthError("Each field must be an object", 400);
    }
    const f = raw as Record<string, unknown>;
    const key =
      typeof f.key === "string" && f.key.trim()
        ? f.key.trim()
        : typeof f.label === "string"
          ? slugify(f.label)
          : "";
    const label = typeof f.label === "string" ? f.label.trim() : "";
    const type = f.type;
    if (!key || !/^[a-z][a-z0-9_]*$/.test(key)) {
      throw new AuthError(
        "field.key must be snake_case starting with a letter",
        400
      );
    }
    if (!label) {
      throw new AuthError("field.label is required", 400);
    }
    if (type !== "text" && type !== "list" && type !== "checkbox") {
      throw new AuthError("field.type must be text|list|checkbox", 400);
    }
    if (seen.has(key)) {
      throw new AuthError(`Duplicate field key: ${key}`, 400);
    }
    seen.add(key);
    out.push({ key, label, type });
  }
  return out;
}

export function initialFieldsFromDefs(
  fields: OrgTemplateFieldDef[]
): Record<string, unknown> {
  const init: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.type === "text") init[f.key] = "";
    else if (f.type === "list") init[f.key] = [];
    else init[f.key] = [] as Array<{ id: string; text: string; done: boolean }>;
  }
  return init;
}

export async function listOrgSessionTemplates(orgId: string) {
  return db
    .select()
    .from(orgSessionTemplates)
    .where(eq(orgSessionTemplates.orgId, orgId))
    .orderBy(desc(orgSessionTemplates.createdAt));
}

export async function getOrgSessionTemplate(orgId: string, id: string) {
  const [row] = await db
    .select()
    .from(orgSessionTemplates)
    .where(
      and(eq(orgSessionTemplates.orgId, orgId), eq(orgSessionTemplates.id, id))
    )
    .limit(1);
  return row ?? null;
}

export async function createOrgSessionTemplate(opts: {
  orgId: string;
  createdBy: string;
  name: string;
  description?: string | null;
  fields: unknown;
  slug?: string;
}) {
  const name = opts.name.trim();
  if (!name) throw new AuthError("name is required", 400);
  const fields = validateFields(opts.fields);
  const slug = (opts.slug?.trim() || slugify(name)).slice(0, 64);
  if (!slug) throw new AuthError("slug is required", 400);

  try {
    const [row] = await db
      .insert(orgSessionTemplates)
      .values({
        orgId: opts.orgId,
        name,
        slug,
        description: opts.description?.trim() || null,
        fields,
        createdBy: opts.createdBy,
      })
      .returning();
    return row;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      throw new AuthError("A session type with this slug already exists", 409);
    }
    throw err;
  }
}

export async function updateOrgSessionTemplate(opts: {
  orgId: string;
  id: string;
  name?: string;
  description?: string | null;
  fields?: unknown;
}) {
  const existing = await getOrgSessionTemplate(opts.orgId, opts.id);
  if (!existing) throw new AuthError("Session type not found", 404);

  const patch: Partial<OrgSessionTemplateRow> = {};
  if (typeof opts.name === "string") {
    const name = opts.name.trim();
    if (!name) throw new AuthError("name is required", 400);
    patch.name = name;
  }
  if (opts.description !== undefined) {
    patch.description =
      typeof opts.description === "string"
        ? opts.description.trim() || null
        : null;
  }
  if (opts.fields !== undefined) {
    patch.fields = validateFields(opts.fields);
  }

  const [row] = await db
    .update(orgSessionTemplates)
    .set(patch)
    .where(
      and(
        eq(orgSessionTemplates.orgId, opts.orgId),
        eq(orgSessionTemplates.id, opts.id)
      )
    )
    .returning();
  return row;
}

export async function deleteOrgSessionTemplate(orgId: string, id: string) {
  const [row] = await db
    .delete(orgSessionTemplates)
    .where(
      and(eq(orgSessionTemplates.orgId, orgId), eq(orgSessionTemplates.id, id))
    )
    .returning();
  if (!row) throw new AuthError("Session type not found", 404);
  return row;
}

export async function seedCustomTemplateStateEvent(opts: {
  sessionId: string;
  actorId: string;
  template: OrgSessionTemplateRow;
}) {
  const fieldDefs = opts.template.fields as OrgTemplateFieldDef[];
  const fields = initialFieldsFromDefs(fieldDefs);
  return appendSessionEvent({
    sessionId: opts.sessionId,
    eventType: "template_state",
    actorId: opts.actorId,
    actorType: "human",
    payload: {
      template_id: `custom:${opts.template.id}`,
      org_session_template_id: opts.template.id,
      name: opts.template.name,
      fields,
      field_defs: fieldDefs,
    },
  });
}
