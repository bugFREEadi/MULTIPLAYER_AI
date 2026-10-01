"use client";

import Link from "next/link";
import {
  FormEvent,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Bug,
  Gavel,
  GitPullRequest,
  History,
  LayoutTemplate,
  Layers,
  List,
  ListChecks,
  PackageCheck,
  Pencil,
  Plus,
  Scale,
  Signpost,
  Telescope,
  Trash2,
  TriangleAlert,
  Type,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type BuiltinTemplate = {
  id: string;
  label: string;
  description: string;
  panels?: Array<{ id: string }>;
};

type FieldDef = {
  key: string;
  label: string;
  type: "text" | "list" | "checkbox";
};

type CustomTemplate = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  fields: FieldDef[];
  createdAt: string | null;
};

const emptyField = (): FieldDef => ({
  key: "",
  label: "",
  type: "text",
});

const BUILTIN_ICONS: Record<string, LucideIcon> = {
  incident_response: TriangleAlert,
  architecture_decision: Scale,
  bug_triage: Bug,
  post_mortem: History,
  code_review: GitPullRequest,
  product_decision: Signpost,
  competitive_research: Telescope,
  legal_review: Gavel,
  client_deliverable: PackageCheck,
};

const FIELD_TYPE_OPTIONS: Array<{
  value: FieldDef["type"];
  label: string;
  icon: LucideIcon;
}> = [
  { value: "text", label: "Text", icon: Type },
  { value: "list", label: "List", icon: List },
  { value: "checkbox", label: "Checklist", icon: ListChecks },
];

const MAX_FIELDS = 12;

function fieldTypeOption(type: string) {
  return FIELD_TYPE_OPTIONS.find((o) => o.value === type);
}

const headRowClass =
  "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]";
const headCellClass =
  "h-9 px-3 text-xs font-medium text-[var(--muted-foreground)]";

function SectionHeading({
  eyebrow,
  title,
  aside,
}: {
  eyebrow: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-section-label">{eyebrow}</p>
        <h2 className="app-card-title mt-1.5">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

export default function SessionTypesClient() {
  const [builtins, setBuiltins] = useState<BuiltinTemplate[]>([]);
  const [custom, setCustom] = useState<CustomTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<FieldDef[]>([emptyField()]);

  const load = useCallback(async () => {
    setError(null);
    const [tRes, cRes] = await Promise.all([
      fetch("/api/sessions/templates"),
      fetch("/api/org/session-templates"),
    ]);
    const tData = (await tRes.json().catch(() => null)) as {
      builtins?: BuiltinTemplate[];
      templates?: BuiltinTemplate[];
      error?: string;
    } | null;
    if (!tRes.ok) {
      setError(
        tData?.error ??
          `Couldn't load built-in session types (error ${tRes.status}).`
      );
      setLoading(false);
      return;
    }
    setBuiltins(tData?.builtins ?? tData?.templates ?? []);

    const cData = (await cRes.json().catch(() => null)) as {
      templates?: CustomTemplate[];
      error?: string;
    } | null;
    if (!cRes.ok) {
      setError(
        cData?.error ??
          `Couldn't load custom session types (error ${cRes.status}).`
      );
      setLoading(false);
      return;
    }
    setCustom(cData?.templates ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onWs = () => void load();
    window.addEventListener("workspace-changed", onWs);
    return () => window.removeEventListener("workspace-changed", onWs);
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setDescription("");
    setFields([emptyField()]);
  }

  function startEdit(t: CustomTemplate) {
    setEditingId(t.id);
    setName(t.name);
    setDescription(t.description ?? "");
    setFields(
      t.fields?.length
        ? t.fields.map((f) => ({
            key: f.key,
            label: f.label,
            type: f.type,
          }))
        : [emptyField()]
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        fields: fields.map((f) => ({
          key: f.key.trim(),
          label: f.label.trim(),
          type: f.type,
        })),
      };
      const res = await fetch(
        editingId
          ? `/api/org/session-templates/${editingId}`
          : "/api/org/session-templates",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          data?.error ?? `Couldn't save session type (error ${res.status}).`
        );
      }
      resetForm();
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't save session type."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeTemplate(id: string) {
    setError(null);
    const res = await fetch(`/api/org/session-templates/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(
        data?.error ?? `Couldn't delete session type (error ${res.status}).`
      );
      return;
    }
    if (editingId === id) resetForm();
    await load();
  }

  function updateField(idx: number, patch: Partial<FieldDef>) {
    const next = [...fields];
    next[idx] = { ...fields[idx], ...patch };
    setFields(next);
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="session-types">
        <PageHeader
          section="session-types"
          title="Session types"
          description={
            <>
              A session type defines the structured fields on a session’s
              shared canvas. A{" "}
              <Link
                href="/settings/patterns"
                className="font-medium section-link underline-offset-2 hover:underline"
              >
                Pattern
              </Link>{" "}
              is different: it sets up agents and checkpoints for a session.
            </>
          }
        />

        {error ? (
          <p className="rounded-[var(--radius-card)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-10 w-48 animate-pulse rounded-[var(--radius)] bg-[var(--surface-2)]" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 animate-pulse rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]"
                />
              ))}
            </div>
          </div>
        ) : (
          <>
            <section className="space-y-4" data-testid="builtin-types">
              <SectionHeading
                eyebrow="Catalog"
                title="Built-in"
                aside={
                  <span className="meta-pill">
                    {builtins.length} type{builtins.length === 1 ? "" : "s"}
                  </span>
                }
              />
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {builtins.map((t) => {
                  const Icon = BUILTIN_ICONS[t.id] ?? LayoutTemplate;
                  const panelCount = t.panels?.length ?? 0;
                  return (
                    <li key={t.id} data-testid={`builtin-type-${t.id}`}>
                      <article className="flex h-full flex-col rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)] p-5">
                        <div className="flex items-start justify-between gap-3">
                          <span
                            aria-hidden
                            className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--foreground)]"
                          >
                            <Icon className="size-[18px]" strokeWidth={1.75} />
                          </span>
                          <span className="pt-0.5 text-[11px] font-medium tracking-wide text-[var(--text-tertiary)]">
                            Built-in
                          </span>
                        </div>
                        <h3 className="mt-4 text-sm font-semibold text-[var(--foreground)]">
                          {t.label}
                        </h3>
                        <p className="mt-1 flex-1 text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                          {t.description}
                        </p>
                        {panelCount > 0 ? (
                          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)]">
                            <Layers className="size-3.5" aria-hidden />
                            {`${panelCount} field${panelCount === 1 ? "" : "s"}`}
                          </p>
                        ) : null}
                      </article>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section
              className="space-y-4 border-t border-[var(--border-subtle)] pt-10"
              data-testid="custom-types"
            >
              <SectionHeading
                eyebrow="Your org"
                title="Custom"
                aside={
                  <span className="meta-pill">
                    {custom.length} type{custom.length === 1 ? "" : "s"}
                  </span>
                }
              />

              {custom.length === 0 ? (
                <EmptyState
                  icon={LayoutTemplate}
                  title="No custom session types yet"
                  description="Use the form below to define structured fields for your team’s own workflows."
                  className="py-12"
                  data-testid="custom-types-empty"
                />
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]">
                  {custom.map((t) => (
                    <li
                      key={t.id}
                      data-testid={`custom-type-${t.id}`}
                      className={cn(
                        "flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[color-mix(in_srgb,var(--surface-2)_35%,transparent)] sm:flex-row sm:items-start sm:gap-4",
                        editingId === t.id &&
                          "bg-[color-mix(in_srgb,var(--surface-2)_45%,transparent)]"
                      )}
                    >
                      <span
                        aria-hidden
                        className="hidden size-9 shrink-0 items-center justify-center rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--foreground)] sm:flex"
                      >
                        <LayoutTemplate className="size-4" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {t.name}
                          </p>
                          {editingId === t.id ? (
                            <span className="meta-pill meta-pill-live">
                              Editing
                            </span>
                          ) : null}
                        </div>
                        {t.description ? (
                          <p className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                            {t.description}
                          </p>
                        ) : null}
                        <ul className="flex flex-wrap gap-1.5 pt-1">
                          {(t.fields ?? []).length === 0 ? (
                            <li className="text-xs text-[var(--text-tertiary)]">
                              No fields
                            </li>
                          ) : (
                            (t.fields ?? []).map((f) => {
                              const opt = fieldTypeOption(f.type);
                              const TypeIcon = opt?.icon ?? Type;
                              return (
                                <li
                                  key={`${t.id}-${f.key}`}
                                  className="meta-pill"
                                  title={`${opt?.label ?? f.type} field`}
                                >
                                  <TypeIcon
                                    className="size-3 text-[var(--text-tertiary)]"
                                    aria-hidden
                                  />
                                  {f.label}
                                </li>
                              );
                            })
                          )}
                        </ul>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => startEdit(t)}
                          className="h-8 gap-1.5 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                        >
                          <Pencil className="size-3.5" aria-hidden />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void removeTemplate(t.id)}
                          className="h-8 gap-1.5 rounded-[var(--radius)] border-[var(--danger-border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                          Delete
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--card)]"
              data-testid="session-type-form"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-6 pb-5">
                <div>
                  <p className="text-section-label">Author</p>
                  <h2 className="app-card-title mt-1.5">
                    {editingId ? "Edit session type" : "Create session type"}
                  </h2>
                  <p className="app-card-description">
                    Name the type and define the structured fields your team
                    fills in on the session canvas.
                  </p>
                </div>
                <span className="meta-pill shrink-0" data-testid="field-count">
                  <Layers
                    className="size-3.5 text-[var(--text-tertiary)]"
                    aria-hidden
                  />
                  {fields.length} of {MAX_FIELDS} fields
                </span>
              </div>

              <form onSubmit={onSubmit}>
                <div className="grid gap-x-10 gap-y-3 border-t border-[var(--border-subtle)] px-6 py-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      Details
                    </h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
                      How this type appears when someone starts a session.
                    </p>
                  </div>
                  <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label
                        htmlFor="session-type-name"
                        className="form-label text-sm"
                      >
                        Name
                      </Label>
                      <Input
                        id="session-type-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        placeholder="Vendor security review"
                        className="section-ring-focus h-10 bg-[var(--surface)] text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label
                        htmlFor="session-type-description"
                        className="form-label text-sm"
                      >
                        Description
                        <span className="ml-1.5 text-xs font-normal text-[var(--text-tertiary)]">
                          Optional
                        </span>
                      </Label>
                      <Input
                        id="session-type-description"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="What this session is for"
                        className="section-ring-focus h-10 bg-[var(--surface)] text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-[var(--border-subtle)] px-6 py-6">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--foreground)]">
                        Fields
                      </h3>
                      <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
                        Each field becomes a panel on the canvas. Leave Key
                        blank to generate it from the label. Up to{" "}
                        {MAX_FIELDS} fields.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setFields([...fields, emptyField()])}
                      className="h-8 gap-1.5 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] hover:bg-[var(--surface-hover)]"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      Add field
                    </Button>
                  </div>

                  <div className="mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)]">
                    <Table>
                      <TableHeader>
                        <TableRow className={headRowClass}>
                          <TableHead className={cn(headCellClass, "w-14 pl-4")}>
                            #
                          </TableHead>
                          <TableHead
                            className={cn(headCellClass, "min-w-[11rem]")}
                          >
                            Key
                          </TableHead>
                          <TableHead
                            className={cn(headCellClass, "min-w-[13rem]")}
                          >
                            Label
                          </TableHead>
                          <TableHead className={cn(headCellClass, "w-44")}>
                            Type
                          </TableHead>
                          <TableHead className={cn(headCellClass, "w-14 pr-4")}>
                            <span className="sr-only">Remove</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {fields.map((f, idx) => (
                          <TableRow
                            key={idx}
                            data-testid={`session-type-field-${idx}`}
                            className="border-[var(--border-subtle)] hover:bg-[color-mix(in_srgb,var(--surface-2)_45%,transparent)]"
                          >
                            <TableCell className="py-2.5 pr-3 pl-4">
                              <span className="inline-flex size-6 items-center justify-center rounded-full bg-[var(--surface-2)] font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
                                {idx + 1}
                              </span>
                            </TableCell>
                            <TableCell className="px-3 py-2.5">
                              <Input
                                placeholder="field_key (lowercase, underscores)"
                                aria-label={`Field ${idx + 1} key`}
                                value={f.key}
                                onChange={(e) =>
                                  updateField(idx, { key: e.target.value })
                                }
                                className="h-9 bg-[var(--surface)] font-mono text-[13px]"
                              />
                            </TableCell>
                            <TableCell className="px-3 py-2.5">
                              <Input
                                placeholder="e.g. Open risks"
                                aria-label={`Field ${idx + 1} label`}
                                value={f.label}
                                onChange={(e) =>
                                  updateField(idx, { label: e.target.value })
                                }
                                required
                                className="h-9 bg-[var(--surface)] text-[13px]"
                              />
                            </TableCell>
                            <TableCell className="px-3 py-2.5">
                              <Select
                                items={FIELD_TYPE_OPTIONS.map((o) => ({
                                  value: o.value,
                                  label: o.label,
                                }))}
                                value={f.type}
                                onValueChange={(v) => {
                                  if (fieldTypeOption(String(v))) {
                                    updateField(idx, {
                                      type: v as FieldDef["type"],
                                    });
                                  }
                                }}
                              >
                                <SelectTrigger
                                  aria-label={`Field ${idx + 1} type`}
                                  data-testid={`session-type-field-type-${idx}`}
                                  className="h-9 w-full min-w-0 text-[13px]"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent
                                  align="start"
                                  alignItemWithTrigger={false}
                                >
                                  {FIELD_TYPE_OPTIONS.map((o) => (
                                    <SelectItem
                                      key={o.value}
                                      value={o.value}
                                      className="text-[13px]"
                                    >
                                      <o.icon
                                        className="size-3.5 text-[var(--text-tertiary)]"
                                        aria-hidden
                                      />
                                      {o.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="py-2.5 pr-4 pl-1 text-right">
                              {fields.length > 1 ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Remove field ${idx + 1}`}
                                  title="Remove field"
                                  className="size-8 rounded-[var(--radius)] text-[var(--text-tertiary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                                  onClick={() =>
                                    setFields(
                                      fields.filter((_, i) => i !== idx)
                                    )
                                  }
                                >
                                  <Trash2
                                    className="size-4"
                                    strokeWidth={1.75}
                                  />
                                </Button>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] px-6 py-4">
                  <Button
                    type="submit"
                    disabled={saving}
                    data-testid="session-type-submit"
                    className="h-9 min-w-[8.5rem] gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--mp-accent-hover)] disabled:opacity-80"
                  >
                    {saving || editingId ? null : (
                      <Plus className="size-4" aria-hidden />
                    )}
                    {saving
                      ? "Saving…"
                      : editingId
                        ? "Save changes"
                        : "Create session type"}
                  </Button>
                  {editingId ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetForm}
                      className="h-9 rounded-[var(--radius)] border-[var(--border)] bg-[var(--surface)] px-4 text-sm hover:bg-[var(--surface-hover)]"
                    >
                      Cancel edit
                    </Button>
                  ) : null}
                </div>
              </form>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
