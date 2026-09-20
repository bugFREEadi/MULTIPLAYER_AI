"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type BuiltinTemplate = {
  id: string;
  label: string;
  description: string;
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
      setError(tData?.error ?? `Failed to load builtins (${tRes.status})`);
      setLoading(false);
      return;
    }
    setBuiltins(tData?.builtins ?? tData?.templates ?? []);

    const cData = (await cRes.json().catch(() => null)) as {
      templates?: CustomTemplate[];
      error?: string;
    } | null;
    if (!cRes.ok) {
      setError(cData?.error ?? `Failed to load custom types (${cRes.status})`);
      setLoading(false);
      return;
    }
    setCustom(cData?.templates ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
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
        throw new Error(data?.error ?? `Save failed (${res.status})`);
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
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
      setError(data?.error ?? `Delete failed (${res.status})`);
      return;
    }
    if (editingId === id) resetForm();
    await load();
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="settings-page space-y-8" data-section="session-types">
        <PageHeader
          section="session-types"
          title="Session types"
          description={
            <>
              A session type defines structured fields on the shared canvas. A{" "}
              <Link
                href="/settings/patterns"
                className="font-medium section-link underline-offset-2 hover:underline"
              >
                Pattern
              </Link>{" "}
              scaffolds agents and checkpoints — a different concept.
            </>
          }
        />

        {error ? (
          <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-base text-[#ffb4b2]">
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="card-prose">Loading…</p>
        ) : (
          <>
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-section-label">Catalog</p>
                  <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                    Built-in
                  </h2>
                </div>
                <Badge
                  variant="secondary"
                  className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
                >
                  {builtins.length} type{builtins.length === 1 ? "" : "s"}
                </Badge>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {builtins.map((t) => (
                  <li key={t.id}>
                    <Card className="settings-card h-full gap-0 py-0 section-card-hover transition-colors">
                      <p className="text-base font-semibold text-[var(--foreground)]">
                        {t.label}
                      </p>
                      <p className="card-prose mt-2">
                        {t.description}
                      </p>
                      <Badge
                        variant="secondary"
                        className="mt-4 w-fit badge-section rounded-full"
                      >
                        built-in
                      </Badge>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-section-label">Org</p>
                  <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
                    Custom
                  </h2>
                </div>
                <Badge
                  variant="secondary"
                  className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-sm text-[var(--muted-foreground)]"
                >
                  {custom.length} type{custom.length === 1 ? "" : "s"}
                </Badge>
              </div>

              {custom.length === 0 ? (
                <div className="settings-empty">
                  <p className="card-prose">No custom session types yet.</p>
                  <p className="card-prose mt-2">
                    Use the form below to define structured fields for your
                    team’s workflows.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {custom.map((t) => (
                    <li key={t.id}>
                      <Card className="settings-card gap-0 py-0 section-card-hover transition-colors">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-2">
                            <p className="text-lg font-semibold text-[var(--foreground)]">
                              {t.name}
                            </p>
                            {t.description ? (
                              <p className="card-prose">
                                {t.description}
                              </p>
                            ) : null}
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {(t.fields ?? []).length === 0 ? (
                                <span className="text-meta">No fields</span>
                              ) : (
                                (t.fields ?? []).map((f) => (
                                  <Badge
                                    key={`${t.id}-${f.key}`}
                                    variant="secondary"
                                    className="rounded-full bg-[var(--surface-2)] text-[var(--muted-foreground)]"
                                  >
                                    {f.label} · {f.type}
                                  </Badge>
                                ))
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => startEdit(t)}
                              className="border-[var(--border)]"
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void removeTemplate(t.id)}
                              className="border-[var(--danger-border)] text-[#ffb4b2] hover:bg-[var(--danger-bg)]"
                            >
                              Delete
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Card className="settings-card gap-0 py-0">
              <CardHeader className="space-y-2 px-0 pb-0 pt-0">
                <p className="text-section-label">Author</p>
                <CardTitle className="text-xl font-semibold text-[var(--foreground)]">
                  {editingId ? "Edit session type" : "Create session type"}
                </CardTitle>
                <CardDescription className="card-prose">
                  Name the type and define the structured fields shown on the
                  canvas.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 pb-0 pt-6">
                <form onSubmit={onSubmit} className="space-y-6">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="space-y-2.5">
                      <Label className="form-label">
                        Name
                      </Label>
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                      />
                    </div>
                    <div className="space-y-2.5">
                      <Label className="form-label">
                        Description
                      </Label>
                      <Input
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="section-ring-focus h-11 bg-[var(--surface-2)] text-base"
                      />
                    </div>
                  </div>

                  <Separator className="bg-[var(--border)]" />

                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-section-label">Fields</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setFields([...fields, emptyField()])}
                        className="border-[var(--border)] bg-[var(--surface-2)]"
                      >
                        Add field
                      </Button>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-[var(--border)]">
                      <Table>
                        <TableHeader>
                          <TableRow className="border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-2)]">
                            <TableHead className="text-[var(--muted-foreground)]">
                              Key
                            </TableHead>
                            <TableHead className="text-[var(--muted-foreground)]">
                              Label
                            </TableHead>
                            <TableHead className="w-36 text-[var(--muted-foreground)]">
                              Type
                            </TableHead>
                            <TableHead className="w-24 text-right text-[var(--muted-foreground)]">
                              {" "}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {fields.map((f, idx) => (
                            <TableRow
                              key={idx}
                              className="border-[var(--border)]"
                            >
                              <TableCell>
                                <Input
                                  placeholder="key (snake_case)"
                                  value={f.key}
                                  onChange={(e) => {
                                    const next = [...fields];
                                    next[idx] = { ...f, key: e.target.value };
                                    setFields(next);
                                  }}
                                  className="section-ring-focus h-10 bg-[var(--surface-2)] font-mono"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  placeholder="Label"
                                  value={f.label}
                                  onChange={(e) => {
                                    const next = [...fields];
                                    next[idx] = {
                                      ...f,
                                      label: e.target.value,
                                    };
                                    setFields(next);
                                  }}
                                  required
                                  className="section-ring-focus h-10 bg-[var(--surface-2)]"
                                />
                              </TableCell>
                              <TableCell>
                                <NativeSelect
                                  value={f.type}
                                  onChange={(e) => {
                                    const next = [...fields];
                                    next[idx] = {
                                      ...f,
                                      type: e.target.value as FieldDef["type"],
                                    };
                                    setFields(next);
                                  }}
                                >
                                  <NativeSelectOption value="text">
                                    text
                                  </NativeSelectOption>
                                  <NativeSelectOption value="list">
                                    list
                                  </NativeSelectOption>
                                  <NativeSelectOption value="checkbox">
                                    checkbox
                                  </NativeSelectOption>
                                </NativeSelect>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={fields.length <= 1}
                                  onClick={() =>
                                    setFields(
                                      fields.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="text-[var(--muted-foreground)] hover:text-[var(--danger)]"
                                >
                                  Remove
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="submit"
                      disabled={saving}
                      size="lg"
                      className="h-11 min-w-[9rem] btn-section px-6 text-base font-semibold"
                    >
                      {saving
                        ? "Saving…"
                        : editingId
                          ? "Save changes"
                          : "Create type"}
                    </Button>
                    {editingId ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={resetForm}
                        className="h-11 border-[var(--border)] px-6"
                      >
                        Cancel edit
                      </Button>
                    ) : null}
                  </div>
                </form>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
