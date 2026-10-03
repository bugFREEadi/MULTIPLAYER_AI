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
    case "control_granted":
    case "control_requested":
    case "control_denied":
    case "control_expired":
    case "control_released":
    case "control_revoked":
    case "control_handed":
    case "control_mode_changed":
    case "suggestion":
    case "template_state":
    case "template_update":
    case "pattern_scaffold":
    case "playbook_extracted":
    case "session_completed":
    case "session_reopened":
      return "branch";
    default:
      return "regular";
  }
}

function markerDotClass(eventType: string): string {
  const kind = markerKind(eventType);
  if (kind === "checkpoint") return "bg-[var(--accent)]";
  if (kind === "branch") return "bg-[var(--muted-foreground)]";
  return "bg-[var(--text-tertiary)]";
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
    case "session_completed":
      return "done";
    case "session_reopened":
      return "reopen";
    case "control_granted":
      return "ctrl✓";
    case "control_requested":
      return "ctrl?";
    case "control_denied":
      return "ctrl✗";
    case "control_expired":
      return "ctrl…";
    case "control_released":
      return "ctrl↓";
    case "control_revoked":
      return "ctrl↩";
    case "control_handed":
      return "ctrl→";
    case "control_mode_changed":
      return "mode";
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

  const activeIndex = Math.max(
    0,
    events.findIndex((e) => e.sequenceNumber === activeSeq)
  );
  const progressPct =
    events.length > 1 ? (activeIndex / (events.length - 1)) * 100 : 100;
  const firstSeq = events[0].sequenceNumber;

  return (
    <section data-testid="timeline-scrubber" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-[var(--foreground)]">Timeline</p>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] ${
              isLive
                ? "bg-[var(--accent-muted)] text-[var(--accent)]"
                : "bg-[var(--surface-2)] text-[var(--muted-foreground)]"
            }`}
          >
            {isLive ? (
              <span
                aria-hidden
                className="size-1.5 rounded-full bg-[var(--accent)]"
              />
            ) : null}
            {isLive ? `live · #${liveSeq}` : `#${activeSeq} / #${liveSeq}`}
          </span>
          {!isLive ? (
            <button
              type="button"
              data-testid="return-to-live"
              onClick={onReturnLive}
              className="text-[11px] font-medium text-[var(--accent)] hover:underline"
            >
              Live
            </button>
          ) : null}
        </div>
      </div>

      <div className="timeline-scroll">
        <div
          className="timeline-track"
          style={{ minWidth: `${events.length * 1.125}rem` }}
        >
          <div className="timeline-track-line" aria-hidden>
            <div
              className="timeline-track-progress"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <ol className="relative z-[1] flex w-full items-center justify-between">
            {events.map((event) => {
              const selected = event.sequenceNumber === activeSeq;
              const past =
                activeSeq != null && event.sequenceNumber <= activeSeq;
              return (
                <li key={event.id} className="flex">
                  <button
                    type="button"
                    data-testid={`scrub-${event.sequenceNumber}`}
                    title={`#${event.sequenceNumber} · ${shortLabel(event.eventType)}`}
                    aria-label={`Jump to event ${event.sequenceNumber} (${shortLabel(event.eventType)})`}
                    aria-pressed={selected}
                    onClick={() => onScrub(event.sequenceNumber)}
                    data-selected={selected ? "true" : undefined}
                    data-future={!past ? "true" : undefined}
                    className="timeline-marker"
                  >
                    <span
                      className={`timeline-marker-dot ${
                        selected ? "" : markerDotClass(event.eventType)
                      }`}
                    />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-[var(--text-tertiary)]">
          <span>#{firstSeq}</span>
          <span>#{liveSeq}</span>
        </div>
      </div>

      <div className="timeline-legend" aria-label="Timeline legend">
        <span className="timeline-legend-item">
          <span className="timeline-legend-dot bg-[var(--text-tertiary)]" />
          Event
        </span>
        <span className="timeline-legend-item">
          <span className="timeline-legend-dot bg-[var(--accent)]" />
          Checkpoint
        </span>
        <span className="timeline-legend-item">
          <span className="timeline-legend-dot bg-[var(--muted-foreground)]" />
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
            className="font-medium text-[var(--accent)] underline-offset-2 hover:underline"
          >
            Back to live
          </button>
        </p>
      ) : null}
    </section>
  );
}
