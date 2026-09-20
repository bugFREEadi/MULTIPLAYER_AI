/** Dark security illustration — roles lock, event log, boundary (SVG, no external img). */
export function SecurityPanelVisual({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 720 280"
      className={`h-full w-full ${className}`}
      aria-hidden
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="720" height="280" fill="#0a0a0a" />
      {/* faint grid */}
      {Array.from({ length: 15 }, (_, i) => (
        <line
          key={`v${i}`}
          x1={48 * i}
          y1="0"
          x2={48 * i}
          y2="280"
          stroke="rgba(255,255,255,0.04)"
          strokeWidth="1"
        />
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <line
          key={`h${i}`}
          x1="0"
          y1={40 * i}
          x2="720"
          y2={40 * i}
          stroke="rgba(255,255,255,0.04)"
          strokeWidth="1"
        />
      ))}

      {/* left: role lock */}
      <g transform="translate(70,55)">
        <rect
          x="0"
          y="48"
          width="140"
          height="100"
          fill="none"
          stroke="rgba(245,243,238,0.35)"
          strokeWidth="1.5"
        />
        <path
          d="M40 48 V32 C40 12 100 12 100 32 V48"
          fill="none"
          stroke="#E85D33"
          strokeWidth="2"
        />
        <circle cx="70" cy="98" r="10" fill="none" stroke="#E85D33" strokeWidth="1.75" />
        <line x1="70" y1="108" x2="70" y2="122" stroke="#E85D33" strokeWidth="1.75" />
        <text
          x="12"
          y="28"
          fill="rgba(245,243,238,0.45)"
          fontSize="11"
          fontFamily="system-ui,sans-serif"
          letterSpacing="1.5"
        >
          ROLES
        </text>
      </g>

      {/* center: event log */}
      <g transform="translate(260,48)">
        <text
          x="0"
          y="14"
          fill="rgba(245,243,238,0.45)"
          fontSize="11"
          fontFamily="system-ui,sans-serif"
          letterSpacing="1.5"
        >
          EVENT LOG
        </text>
        {[
          { y: 40, label: "tool.call · deploy", accent: false },
          { y: 78, label: "checkpoint · paused", accent: true },
          { y: 116, label: "approval · auditor", accent: false },
          { y: 154, label: "branch.merge · B→A", accent: false },
        ].map((row) => (
          <g key={row.y}>
            <rect
              x="0"
              y={row.y}
              width="200"
              height="28"
              fill={row.accent ? "rgba(232,93,51,0.12)" : "rgba(255,255,255,0.04)"}
              stroke={row.accent ? "rgba(232,93,51,0.45)" : "rgba(255,255,255,0.1)"}
              strokeWidth="1"
            />
            <circle
              cx="14"
              cy={row.y + 14}
              r="3"
              fill={row.accent ? "#E85D33" : "rgba(245,243,238,0.35)"}
            />
            <text
              x="28"
              y={row.y + 17}
              fill={row.accent ? "#E85D33" : "rgba(245,243,238,0.7)"}
              fontSize="11"
              fontFamily="ui-monospace,monospace"
            >
              {row.label}
            </text>
          </g>
        ))}
      </g>

      {/* right: boundary */}
      <g transform="translate(510,55)">
        <text
          x="0"
          y="14"
          fill="rgba(245,243,238,0.45)"
          fontSize="11"
          fontFamily="system-ui,sans-serif"
          letterSpacing="1.5"
        >
          BOUNDARY
        </text>
        <rect
          x="0"
          y="32"
          width="150"
          height="130"
          fill="none"
          stroke="rgba(245,243,238,0.28)"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
        <rect
          x="18"
          y="52"
          width="114"
          height="50"
          fill="rgba(255,255,255,0.05)"
          stroke="rgba(245,243,238,0.35)"
          strokeWidth="1"
        />
        <text
          x="30"
          y="82"
          fill="rgba(245,243,238,0.65)"
          fontSize="12"
          fontFamily="system-ui,sans-serif"
        >
          Org memory
        </text>
        <rect
          x="18"
          y="118"
          width="70"
          height="28"
          fill="rgba(232,93,51,0.1)"
          stroke="rgba(232,93,51,0.4)"
          strokeWidth="1"
        />
        <text
          x="28"
          y="136"
          fill="#E85D33"
          fontSize="10"
          fontFamily="system-ui,sans-serif"
        >
          Guest
        </text>
      </g>
    </svg>
  );
}
