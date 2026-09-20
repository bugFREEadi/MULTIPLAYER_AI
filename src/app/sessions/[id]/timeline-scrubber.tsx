"use client";

type ScrubEvent = {
  id: string;
  sequenceNumber: number;
  eventType: string;
};

function markerKind(
  eventType: string
): "regular" | "checkpoint" | "branch" {
  switch (eventType) {
    case "checkpoint_raised":
    case "checkpoint_resolved":
      return "checkpoint";
    case "handoff_brief":
    case "role_change":
    case "suggestion":
    case "template_state":
    case "template_update":
    case "pattern_scaffold":
    case "playbook_extracted":
      return "branch";
    default:
      return "regular";
  }
}

function markerDotClass(eventType: string): string {
  const kind = markerKind(eventType);
  if (kind === "checkpoint") return "bg-[var(--accent-pink)]";
  if (kind === "branch") return "bg-[#737373]";
  return "bg-[#525252]";
}

function shortLabel(eventType: string): string {
  switch (eventType) {
    case "user_message":
      return "user";
    case "agent_message":
      return "agent";
    case "agent_tool_call":
      return "tool";
    case "checkpoint_raised":
      return "cp↑";
    case "checkpoint_resolved":
      return "cp✓";
    case "handoff_brief":
      return "handoff";
    case "suggestion":
      return "suggest";
    case "template_state":
      return "tmpl";
    case "template_update":
      return "tmpl↑";
    case "role_change":
      return "role";
    default:
      return eventType.slice(0, 6);
  }
}

type Props = {
  events: ScrubEvent[];
  throughSequence: number | null;
  onScrub: (sequenceNumber: number) => void;
  onReturnLive: () => void;
};

/**
 * Timeline scrubber — Feature 1.6 / 1.7 (Step 16).
 * Compact track; click a marker to reconstruct events 0..N.
 */
export default function TimelineScrubber({
  events,
  throughSequence,
  onScrub,
  onReturnLive,
}: Props) {
  const liveSeq =
    events.length > 0 ? events[events.length - 1].sequenceNumber : 0;
  const isLive = throughSequence == null || throughSequence >= liveSeq;
  const activeSeq = isLive ? liveSeq : throughSequence;

  if (events.length === 0) {
    return (
      <section
        data-testid="timeline-scrubber"
        className="text-xs text-[var(--text-tertiary)]"
      >
        Timeline empty — events appear as the session progresses.
      </section>
    );
  }

  const progressPct =
    liveSeq > 0 ? Math.min(100, Math.max(0, (activeSeq / liveSeq) * 100)) : 0;

  return (
    <section data-testid="timeline-scrubber" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted-foreground)]">Timeline</p>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
            {isLive ? `live · #${liveSeq}` : `#${activeSeq} / #${liveSeq}`}
          </span>
          {!isLive ? (
            <button
              type="button"
              data-testid="return-to-live"
              onClick={onReturnLive}
              className="text-[10px] font-medium text-[var(--accent-pink)] hover:underline"
            >
              Live
            </button>
          ) : null}
        </div>
      </div>

      <div className="timeline-track">
        <div className="timeline-track-line" aria-hidden>
          <div
            className="timeline-track-progress"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <ol className="relative z-[1] flex w-full flex-wrap items-center gap-1">
          {events.map((event) => {
            const selected = event.sequenceNumber === activeSeq;
            const past =
              activeSeq != null && event.sequenceNumber <= activeSeq;
            return (
              <li key={event.id}>
                <button
                  type="button"
                  data-testid={`scrub-${event.sequenceNumber}`}
                  title={`#${event.sequenceNumber} ${event.eventType}`}
                  aria-label={`Jump to event ${event.sequenceNumber} (${event.eventType})`}
                  aria-pressed={selected}
                  onClick={() => onScrub(event.sequenceNumber)}
                  className={`group relative flex h-6 min-w-6 flex-col items-center justify-center rounded px-1 transition ${
                    selected
                      ? "bg-[var(--accent-pink-muted)] ring-1 ring-[var(--accent-pink)]/50"
                      : past
                        ? "hover:bg-[var(--surface-hover)]"
                        : "opacity-50 hover:opacity-80"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      selected
                        ? "bg-[var(--accent-pink)]"
                        : markerDotClass(event.eventType)
                    }`}
                  />
                  <span className="mt-0.5 text-[8px] leading-none text-[var(--text-tertiary)]">
                    {event.sequenceNumber}
                  </span>
                  <span className="pointer-events-none absolute -bottom-5 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[9px] text-[var(--foreground)] ring-1 ring-[var(--border)] group-hover:block">
                    {shortLabel(event.eventType)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="timeline-legend" aria-label="Timeline legend">
        <span className="timeline-legend-item">
          <span className="timeline-legend-dot bg-[#525252]" />
          Event
        </span>
        <span className="timeline-legend-item">
          <span className="timeline-legend-dot bg-[var(--accent-pink)]" />
          Checkpoint
        </span>
        <span className="timeline-legend-item">
          <span className="timeline-legend-dot bg-[#737373]" />
          System
        </span>
      </div>

      {!isLive ? (
        <p
          data-testid="replay-banner"
          className="text-xs text-[var(--muted-foreground)]"
        >
          Viewing as of #{activeSeq}.{" "}
          <button
            type="button"
            onClick={onReturnLive}
            className="font-medium text-[var(--accent-pink)] underline-offset-2 hover:underline"
          >
            Return to live
          </button>
        </p>
      ) : null}
    </section>
  );
}
