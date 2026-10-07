"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  deriveTemplateFields,
  getSessionTemplate,
  type SessionTemplateId,
} from "@/lib/sessions/session-templates";

type SessionEvent = {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
};

type Props = {
  sessionId: string;
  templateId: SessionTemplateId;
  events: SessionEvent[];
  canEdit: boolean;
  onEventsChanged: () => Promise<void>;
};

export function TemplateStructuredPanels({
  sessionId,
  templateId,
  events,
  canEdit,
  onEventsChanged,
}: Props) {
  const def = getSessionTemplate(templateId);
  const fields = useMemo(
    () => deriveTemplateFields(templateId, events),
    [templateId, events]
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [optionTitle, setOptionTitle] = useState("");
  const [optionNotes, setOptionNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!def) return null;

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

  async function onAddString(e: FormEvent, field: string) {
    e.preventDefault();
    const value = (drafts[field] ?? "").trim();
    if (!value || busy) return;
    setDrafts((prev) => ({ ...prev, [field]: "" }));
    await postUpdate({ field, action: "add", value });
  }

  async function onAddChecklist(e: FormEvent, field: string) {
    e.preventDefault();
    const text = (drafts[field] ?? "").trim();
    if (!text || busy) return;
    setDrafts((prev) => ({ ...prev, [field]: "" }));
    await postUpdate({
      field,
      action: "add_item",
      value: { id: `m_${Date.now()}`, text, done: false },
    });
  }

  async function onAddOption(e: FormEvent, field: string) {
    e.preventDefault();
    const title = optionTitle.trim();
    if (!title || busy) return;
    const id = `o_${Date.now()}`;
    setOptionTitle("");
    setOptionNotes("");
    await postUpdate({
      field,
      action: "add_item",
      value: { id, title, notes: optionNotes.trim() },
    });
  }

  return (
    <section
      data-testid={`template-panels-${templateId}`}
      className="mb-3 space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--foreground)]">
          {def.label} panels
        </h2>
        <span className="text-[10px] uppercase tracking-wide text-[var(--muted-foreground)]">
          {templateId}
        </span>
      </div>

      {error ? (
        <p className="text-xs text-rose-400">{error}</p>
      ) : null}

      {def.panels.map((panel) => {
        if (panel.kind === "text") {
          const value =
            typeof fields[panel.id] === "string"
              ? (fields[panel.id] as string)
              : "";
          return (
            <div
              key={panel.id}
              data-testid={`panel-${panel.id}`}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)]">
                {panel.label}
              </p>
              {canEdit ? (
                <textarea
                  value={drafts[panel.id] ?? value}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [panel.id]: e.target.value,
                    }))
                  }
                  onBlur={() => {
                    const next = (drafts[panel.id] ?? value).trim();
                    if (next === value.trim() || busy) return;
                    void postUpdate({
                      field: panel.id,
                      action: "set",
                      value: next,
                    });
                  }}
                  rows={3}
                  disabled={busy}
                  className="mt-2 w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs text-[var(--foreground)]"
                  placeholder={`Enter ${panel.label.toLowerCase()}…`}
                />
              ) : (
                <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted-foreground)]">
                  {value.trim() || "—"}
                </p>
              )}
            </div>
          );
        }

        if (panel.kind === "string_list") {
          const items = Array.isArray(fields[panel.id])
            ? (fields[panel.id] as string[])
            : [];
          return (
            <div
              key={panel.id}
              data-testid={`panel-${panel.id}`}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)]">
                {panel.label}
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
                              field: panel.id,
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
                  onSubmit={(e) => void onAddString(e, panel.id)}
                  className="mt-2 flex gap-2"
                >
                  <input
                    value={drafts[panel.id] ?? ""}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [panel.id]: e.target.value,
                      }))
                    }
                    placeholder={`Add ${panel.label.toLowerCase()}…`}
                    className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--foreground)]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !(drafts[panel.id] ?? "").trim()}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-xs text-[var(--background)] disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              ) : null}
            </div>
          );
        }

        if (panel.kind === "checklist") {
          const items = Array.isArray(fields[panel.id])
            ? (fields[panel.id] as Array<{
                id: string;
                text: string;
                done: boolean;
              }>)
            : [];
          return (
            <div
              key={panel.id}
              data-testid={`panel-${panel.id}`}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)]">
                {panel.label}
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
                            field: panel.id,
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
                  onSubmit={(e) => void onAddChecklist(e, panel.id)}
                  className="mt-2 flex gap-2"
                >
                  <input
                    value={drafts[panel.id] ?? ""}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [panel.id]: e.target.value,
                      }))
                    }
                    placeholder={`Add ${panel.label.toLowerCase()}…`}
                    className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--foreground)]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !(drafts[panel.id] ?? "").trim()}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-xs text-[var(--background)] disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              ) : null}
            </div>
          );
        }

        if (panel.kind === "option_list") {
          const items = Array.isArray(fields[panel.id])
            ? (fields[panel.id] as Array<{
                id: string;
                title: string;
                notes: string;
              }>)
            : [];
          const recommended =
            typeof fields.recommended_option_id === "string"
              ? fields.recommended_option_id
              : null;
          return (
            <div
              key={panel.id}
              data-testid={`panel-${panel.id}`}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <p className="text-xs font-medium text-[var(--foreground)]">
                {panel.label}
              </p>
              {items.length === 0 ? (
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">None yet.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className={`rounded border px-2 py-1.5 text-sm ${
                        recommended === item.id
                          ? "border-[var(--accent-pink)]/40 bg-[var(--accent-pink-muted)]"
                          : "border-[var(--border)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium text-[var(--foreground)]">
                          {item.title}
                        </p>
                        {canEdit ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void postUpdate({
                                field: "recommended_option_id",
                                action: "set",
                                value: item.id,
                              })
                            }
                            className="text-[10px] uppercase text-[var(--accent-pink)] underline"
                          >
                            {recommended === item.id
                              ? "Recommended"
                              : "Recommend"}
                          </button>
                        ) : recommended === item.id ? (
                          <span className="text-[10px] uppercase text-[var(--accent-pink)]">
                            Recommended
                          </span>
                        ) : null}
                      </div>
                      {item.notes ? (
                        <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                          {item.notes}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {canEdit ? (
                <form
                  onSubmit={(e) => void onAddOption(e, panel.id)}
                  className="mt-2 space-y-1"
                >
                  <input
                    value={optionTitle}
                    onChange={(e) => setOptionTitle(e.target.value)}
                    placeholder="Option title…"
                    className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--foreground)]"
                  />
                  <input
                    value={optionNotes}
                    onChange={(e) => setOptionNotes(e.target.value)}
                    placeholder="Notes (optional)…"
                    className="w-full rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--foreground)]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !optionTitle.trim()}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-xs text-[var(--background)] disabled:opacity-50"
                  >
                    Add option
                  </button>
                </form>
              ) : null}
            </div>
          );
        }

        return null;
      })}
    </section>
  );
}
