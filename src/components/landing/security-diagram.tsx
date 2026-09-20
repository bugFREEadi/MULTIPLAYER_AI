/** Dark-panel security diagram — lock, roles, event log (no R3F / no images). */
export function SecurityDiagram({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 720 280"
      className={`h-full w-full ${className}`}
      aria-hidden
      preserveAspectRatio="xMidYMid meet"
    >
      <rect width="720" height="280" fill="#0a0a0a" />

      {/* Lock / vault */}
      <path
        d="M118 168 L180 132 L242 168 L180 204 Z"
        fill="none"
        stroke="#F5F3EE"
        strokeWidth="1.6"
      />
      <path
        d="M118 168 L118 198 L180 234 L180 204"
        fill="none"
        stroke="#8A8780"
        strokeWidth="1.35"
      />
      <path
        d="M242 168 L242 198 L180 234 L180 204"
        fill="none"
        stroke="#8A8780"
        strokeWidth="1.35"
      />
      <path
        d="M152 128 C152 108 208 108 208 128 L208 148 L152 148 Z"
        fill="none"
        stroke="#E85D33"
        strokeWidth="1.75"
      />
      <circle cx="180" cy="172" r="5" fill="#E85D33" />

      {/* Roles column */}
      <text
        x="320"
        y="58"
        fill="#8A8780"
        fontSize="11"
        fontFamily="ui-sans-serif, system-ui"
        letterSpacing="1.6"
      >
        ROLES
      </text>
      {[
        { y: 78, label: "Pilot", accent: true },
        { y: 118, label: "Reviewer", accent: false },
        { y: 158, label: "Auditor", accent: false },
        { y: 198, label: "Observer", accent: false },
      ].map((r) => (
        <g key={r.label}>
          <rect
            x="300"
            y={r.y}
            width="140"
            height="28"
            fill={r.accent ? "rgba(232,93,51,0.14)" : "rgba(255,255,255,0.04)"}
            stroke={r.accent ? "#E85D33" : "rgba(255,255,255,0.12)"}
            strokeWidth="1"
          />
          <text
            x="316"
            y={r.y + 18}
            fill={r.accent ? "#E85D33" : "#F5F3EE"}
            fontSize="12"
            fontFamily="ui-sans-serif, system-ui"
          >
            {r.label}
          </text>
        </g>
      ))}

      {/* Event log */}
      <text
        x="500"
        y="58"
        fill="#8A8780"
        fontSize="11"
        fontFamily="ui-sans-serif, system-ui"
        letterSpacing="1.6"
      >
        EVENT LOG
      </text>
      {[
        { y: 78, t: "14:02  policy.pause  deploy", hot: true },
        { y: 112, t: "14:01  tool.github.write", hot: false },
        { y: 146, t: "14:00  role.approve  Ada", hot: false },
        { y: 180, t: "13:58  branch.fork  B", hot: false },
        { y: 214, t: "13:55  session.start", hot: false },
      ].map((e) => (
        <g key={e.t}>
          <rect
            x="480"
            y={e.y}
            width="210"
            height="26"
            fill="rgba(255,255,255,0.03)"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="1"
          />
          <text
            x="492"
            y={e.y + 17}
            fill={e.hot ? "#E85D33" : "#A8A59E"}
            fontSize="11"
            fontFamily="ui-monospace, monospace"
          >
            {e.t}
          </text>
        </g>
      ))}

      {/* Connector lines */}
      <path
        d="M242 168 L300 132"
        fill="none"
        stroke="rgba(232,93,51,0.45)"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />
      <path
        d="M440 132 L480 120"
        fill="none"
        stroke="rgba(245,243,238,0.25)"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />
    </svg>
  );
}
