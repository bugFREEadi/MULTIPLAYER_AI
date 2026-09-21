"use client";

import { useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Contact form — does not POST to an API. Submits by opening a mailto:
 * with name/email/message in the body (real path = email client).
 */
export function ContactMailtoForm({ to }: { to: string | null }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!to) return;
    const subject = encodeURIComponent(
      name.trim() ? `Multiplayer AI — from ${name.trim()}` : "Multiplayer AI inquiry"
    );
    const body = encodeURIComponent(
      [
        name.trim() && `Name: ${name.trim()}`,
        email.trim() && `Reply-to: ${email.trim()}`,
        "",
        message.trim() || "(no message)",
      ]
        .filter(Boolean)
        .join("\n")
    );
    window.location.href = `mailto:${to}?subject=${subject}&body=${body}`;
  }

  const field =
    "mt-1.5 w-full rounded-none border border-[var(--border)] bg-[var(--bg-white)] px-3 py-2.5 text-[15px] text-[var(--text)] outline-none placeholder:text-[var(--text-faint)] focus:border-[var(--text)]/30";

  if (!to) {
    return (
      <p className="rounded-none border border-dashed border-[var(--border)] bg-[var(--bg-soft)] px-4 py-5 text-[15px] leading-6 text-[var(--text-muted)]">
        Email us directly once{" "}
        <code className="text-[13px] text-[var(--text)]">
          NEXT_PUBLIC_CONTACT_EMAIL
        </code>{" "}
        is set in the environment. Until then, use Get started on the homepage
        or the waitlist.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 text-left">
      <p className="text-[14px] text-[var(--text-muted)]">
        Prefer a form? We’ll open your email client with the message ready —
        nothing is stored on our servers yet.
      </p>
      <label className="block text-[13px] font-medium text-[var(--text-muted)]">
        Name
        <input
          name="name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={field}
        />
      </label>
      <label className="block text-[13px] font-medium text-[var(--text-muted)]">
        Email
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={field}
        />
      </label>
      <label className="block text-[13px] font-medium text-[var(--text-muted)]">
        Message
        <textarea
          name="message"
          required
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={cn(field, "resize-y min-h-[7rem]")}
        />
      </label>
      <button
        type="submit"
        className={cn(
          buttonVariants({ size: "lg" }),
          "rounded-none bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)]"
        )}
      >
        Open email draft
      </button>
    </form>
  );
}
