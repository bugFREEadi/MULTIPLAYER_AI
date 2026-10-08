"use client";

import Markdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import { cn } from "@/lib/utils";

/**
 * The one place session message text is rendered.
 *
 * Message bodies are user- and model-authored, so rendering is deliberately
 * narrow: no raw HTML, no images, no headings, no tables. Raw HTML in the
 * source shows as the literal characters the author typed, which is what
 * react-markdown does without `rehype-raw` — nothing here enables it, and
 * nothing here uses `dangerouslySetInnerHTML`.
 *
 * This is display only. The event log still stores the exact text that was
 * submitted, so replay and the audit CSV export are untouched.
 */

/** Everything else is replaced by its own text via `unwrapDisallowed`. */
const ALLOWED = [
  "p",
  "br",
  "strong",
  "em",
  "code",
  "pre",
  "ol",
  "ul",
  "li",
  "blockquote",
  "a",
];

const SAFE_URL = /^(?:https?:|mailto:)/i;

/**
 * Allow-list of link protocols. Anything else — `javascript:`, `data:`,
 * relative paths — yields an empty href, and the `a` renderer below turns
 * those into plain text.
 */
function safeUrl(url: string) {
  const trimmed = url.trim();
  return SAFE_URL.test(trimmed) ? trimmed : "";
}

const components: Components = {
  a({ href, children }) {
    if (!href) return <>{children}</>;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        {children}
      </a>
    );
  },
};

export function MessageText({
  children,
  className,
}: {
  /** Raw message text as stored in the event log. */
  children: string;
  className?: string;
}) {
  return (
    <div
      data-testid="message-text"
      className={cn(
        // Bubbles set `whitespace-pre-wrap` for plain text; block elements
        // handle their own spacing once markdown is parsed.
        // `min-w-0` lets the block shrink inside the bubble's flex column;
        // without it an unbreakable code line sets the width and nothing
        // scrolls.
        // `break-words` wraps an unbreakable run (a URL, hash, or long inline
        // code span) instead of letting it widen the timeline. It has no
        // effect inside `pre`, which keeps its own horizontal scroll.
        "min-w-0 space-y-2 break-words whitespace-normal [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        // Long lines inside a fence scroll instead of widening the bubble.
        "[&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-black/8 [&_pre]:p-2.5 [&_pre]:font-mono [&_pre]:text-[0.9em] [&_pre]:whitespace-pre",
        "[&_pre>code]:bg-transparent [&_pre>code]:p-0 [&_pre>code]:text-[1em]",
        "[&_code]:rounded [&_code]:bg-black/8 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.9em]",
        "[&_ol]:list-decimal [&_ul]:list-disc [&_ol]:pl-5 [&_ul]:pl-5",
        "[&_blockquote]:border-l-2 [&_blockquote]:border-current/25 [&_blockquote]:pl-3 [&_blockquote]:opacity-80",
        className
      )}
    >
      <Markdown
        remarkPlugins={[remarkBreaks]}
        allowedElements={ALLOWED}
        unwrapDisallowed
        urlTransform={safeUrl}
        components={components}
      >
        {children}
      </Markdown>
    </div>
  );
}
