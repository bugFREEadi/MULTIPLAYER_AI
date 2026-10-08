/**
 * Markdown shortcuts for the session composer.
 *
 * Each helper takes the textarea value plus its selection and returns the new
 * value with the selection to restore. All of them toggle: running the same
 * shortcut twice on the same text leaves it as it was.
 */

export type ComposerSelection = {
  value: string;
  start: number;
  end: number;
};

const BOLD = "**";
const FENCE = "```";
const NUMBERED = /^(\s*)\d+\.\s+/;

/** Expands a selection to cover every line it touches. */
function lineRange(value: string, start: number, end: number) {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end);
  const to = nextBreak === -1 ? value.length : nextBreak;
  return { from, to };
}

export function toggleBold({
  value,
  start,
  end,
}: ComposerSelection): ComposerSelection {
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);

  if (selected.length >= BOLD.length * 2 && selected.startsWith(BOLD) && selected.endsWith(BOLD)) {
    const stripped = selected.slice(BOLD.length, -BOLD.length);
    return {
      value: before + stripped + after,
      start,
      end: start + stripped.length,
    };
  }

  if (before.endsWith(BOLD) && after.startsWith(BOLD)) {
    return {
      value: before.slice(0, -BOLD.length) + selected + after.slice(BOLD.length),
      start: start - BOLD.length,
      end: end - BOLD.length,
    };
  }

  const caret = start + BOLD.length;
  return {
    value: `${before}${BOLD}${selected}${BOLD}${after}`,
    start: caret,
    end: caret + selected.length,
  };
}

export function toggleCodeBlock({
  value,
  start,
  end,
}: ComposerSelection): ComposerSelection {
  const { from, to } = lineRange(value, start, end);
  const block = value.slice(from, to);
  const lines = block.split("\n");

  if (
    lines.length >= 2 &&
    lines[0].trim() === FENCE &&
    lines[lines.length - 1].trim() === FENCE
  ) {
    const inner = lines.slice(1, -1).join("\n");
    return {
      value: value.slice(0, from) + inner + value.slice(to),
      start: from,
      end: from + inner.length,
    };
  }

  // Fencing leaves the inner text selected, so a second press sees the fences
  // on the lines just outside the selection rather than inside it.
  if (from > 0 && to < value.length) {
    const openEnd = from - 1;
    const openStart = value.lastIndexOf("\n", openEnd - 1) + 1;
    const closeStart = to + 1;
    const closeBreak = value.indexOf("\n", closeStart);
    const closeEnd = closeBreak === -1 ? value.length : closeBreak;
    if (
      value.slice(openStart, openEnd).trim() === FENCE &&
      value.slice(closeStart, closeEnd).trim() === FENCE
    ) {
      return {
        value: value.slice(0, openStart) + block + value.slice(closeEnd),
        start: openStart,
        end: openStart + block.length,
      };
    }
  }

  const fenced = `${FENCE}\n${block}\n${FENCE}`;
  return {
    value: value.slice(0, from) + fenced + value.slice(to),
    start: from + FENCE.length + 1,
    end: from + FENCE.length + 1 + block.length,
  };
}

export function toggleNumberedList({
  value,
  start,
  end,
}: ComposerSelection): ComposerSelection {
  const { from, to } = lineRange(value, start, end);
  const lines = value.slice(from, to).split("\n");
  const numbered = lines.filter((l) => l.trim()).every((l) => NUMBERED.test(l));

  let counter = 0;
  const next = lines
    .map((line) => {
      if (!line.trim()) return line;
      if (numbered) return line.replace(NUMBERED, "$1");
      counter += 1;
      return `${counter}. ${line}`;
    })
    .join("\n");

  return {
    value: value.slice(0, from) + next + value.slice(to),
    start: from,
    end: from + next.length,
  };
}

/**
 * Maps a composer keystroke to a formatting helper.
 * Mirrors Slack: bold, code block, ordered list.
 */
export function composerShortcut(event: {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (!event.shiftKey && key === "b") return toggleBold;
  if (event.shiftKey && key === "c") return toggleCodeBlock;
  if (event.shiftKey && event.code === "Digit7") return toggleNumberedList;
  return null;
}
