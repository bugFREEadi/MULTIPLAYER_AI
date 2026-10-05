"use client";

import { FormEvent, useMemo, useState } from "react";
import { foldTemplateFieldEvents } from "@/lib/sessions/session-templates";

type SessionEvent = {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
};

type FieldDef = {
  key: string;
  label: string;
  type: "text" | "list" | "checkbox";
};

type Props = {
  sessionId: string;
  events: SessionEvent[];
  canEdit: boolean;
  onEventsChanged: () => Promise<void>;
};

function parseFieldDefs(raw: unknown): FieldDef[] {
  if (!Array.isArray(raw)) return [];
  const out: FieldDef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const key = typeof f.key === "string" ? f.key : "";
    const label = typeof f.label === "string" ? f.label : key;
    const type = f.type;
    if (!key) continue;
    if (type !== "text" && type !== "list" && type !== "checkbox") continue;
    out.push({ key, label, type });
  }
  return out;
}

function findCustomTemplateMeta(events: SessionEvent[]): {
  name: string;
  fieldDefs: FieldDef[];
} | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.eventType !== "template_state") continue;
    const orgId = e.payload.org_session_template_id;
    if (typeof orgId !== "string" || !orgId) continue;
    const fieldDefs = parseFieldDefs(e.payload.field_defs);
    if (fieldDefs.length === 0) continue;
    const name =
      typeof e.payload.name === "string" && e.payload.name.trim()
        ? e.payload.name.trim()
        : "Custom session type";
    return { name, fieldDefs };
  }
  return null;
}

function emptyFieldsFromDefs(defs: FieldDef[]): Record<string, unknown> {
  const init: Record<string, unknown> = {};
  for (const f of defs) {
    if (f.type === "text") init[f.key] = "";
    else if (f.type === "list") init[f.key] = [];
    else init[f.key] = [] as Array<{ id: string; text: string; done: boolean }>;
  }
  return init;
}

export function CustomTemplatePanels({
  sessionId,
  events,
  canEdit,
  onEventsChanged,
}: Props) {
  const meta = useMemo(() => findCustomTemplateMeta(events), [events]);
  const fields = useMemo(() => {
    if (!meta) return {};
    return foldTemplateFieldEvents(emptyFieldsFromDefs(meta.fieldDefs), events);
  }, [meta, events]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!meta) return null;

  async function postUpdate(body: {
    field: string;
    action: string;
    value: unknown;
  }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/template-updates`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? `Update failed (${res.status})`);
      }
      await onEventsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function onAddList(e: FormEvent, field: string) {
    e.preventDefault();
    const value = (drafts[field] ?? "").trim();
    if (!value || busy) return;
    setDrafts((prev) => ({ ...prev, [field]: "" }));
    await postUpdate({ field, action: "add", value });
  }

  async function onAddCheckbox(e: FormEvent, field: string) {
    e.preventDefault();
    const text = (drafts[field] ?? "").trim();
    if (!text || busy) return;
    setDrafts((prev) => ({ ...prev, [field]: "" }));
    await postUpdate({
      field,
      action: "add_item",
      value: { id: `c_${Date.now()}`, text, done: false },
    });
  }

  return (
    <section
      data-testid="custom-template-panels"
      className="mb-3 space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--foreground)]">
          {meta.name} panels
        </h2>
        <span className="text-[10px] uppercase tracking-wide text-[var(--muted-foreground)]">
          custom
        </span>
      </div>

      {error ? (
        <p className="text-xs text-rose-400">{error}</p>
      ) : null}

      {meta.fieldDefs.map((field) => {
        if (field.type === "text") {
          const value =
            typeof fields[field.key] === "string"
              ? (fields[field.key] as string)
              : "";
          return (
            <div
              key={field.key}
              data-testid={`panel-${field.key}`}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)]">
                {field.label}
              </p>
              {canEdit ? (
                <textarea
                  value={drafts[field.key] ?? value}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [field.key]: e.target.value,
                    }))
                  }
                  onBlur={() => {
                    const next = (drafts[field.key] ?? value).trim();
                    if (next === value.trim() || busy) return;
                    void postUpdate({
                      field: field.key,
                      action: "set",
                      value: next,
                    });
                  }}
                  rows={3}
                  disabled={busy}
                  className="mt-2 w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs text-[var(--foreground)]"
                  placeholder={`Enter ${field.label.toLowerCase()}…`}
                />
              ) : (
                <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted-foreground)]">
                  {value.trim() || "—"}
                </p>
              )}
            </div>
          );
        }

        if (field.type === "list") {
          const items = Array.isArray(fields[field.key])
            ? (fields[field.key] as string[])
            : [];
          return (
            <div
              key={field.key}
              data-testid={`panel-${field.key}`}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)]">
                {field.label}
              </p>
              {items.length === 0 ? (
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">None yet.</p>
              ) : (
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-[var(--foreground)]">
                  {items.map((item) => (
                    <li
                      key={item}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>{item}</span>
                      {canEdit ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void postUpdate({
                              field: field.key,
                              action: "remove",
                              value: item,
                            })
                          }
                          className="text-[10px] uppercase text-[var(--muted-foreground)] hover:text-rose-400"
                        >
                          Remove
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {canEdit ? (
                <form
                  onSubmit={(e) => void onAddList(e, field.key)}
                  className="mt-2 flex gap-2"
                >
                  <input
                    value={drafts[field.key] ?? ""}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder={`Add ${field.label.toLowerCase()}…`}
                    className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--foreground)]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !(drafts[field.key] ?? "").trim()}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-xs text-[var(--background)] disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              ) : null}
            </div>
          );
        }

        // checkbox
        const items = Array.isArray(fields[field.key])
          ? (fields[field.key] as Array<{
              id: string;
              text: string;
              done: boolean;
            }>)
          : [];
        return (
          <div
            key={field.key}
            data-testid={`panel-${field.key}`}
            className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          >
            <p className="text-xs font-medium text-[var(--foreground)]">
              {field.label}
            </p>
            {items.length === 0 ? (
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">None yet.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(item.done)}
                      disabled={!canEdit || busy}
                      onChange={() =>
                        void postUpdate({
                          field: field.key,
                          action: "toggle_done",
                          value: item.id,
                        })
                      }
                    />
                    <span
                      className={
                        item.done
                          ? "text-[var(--muted-foreground)] line-through"
                          : "text-[var(--foreground)]"
                      }
                    >
                      {item.text}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {canEdit ? (
              <form
                onSubmit={(e) => void onAddCheckbox(e, field.key)}
                className="mt-2 flex gap-2"
              >
                <input
                  value={drafts[field.key] ?? ""}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [field.key]: e.target.value,
                    }))
                  }
                  placeholder={`Add ${field.label.toLowerCase()}…`}
                  className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--foreground)]"
                />
                <button
                  type="submit"
                  disabled={busy || !(drafts[field.key] ?? "").trim()}
                  className="rounded bg-[var(--accent)] px-2 py-1 text-xs text-[var(--background)] disabled:opacity-50"
                >
                  Add
                </button>
              </form>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
