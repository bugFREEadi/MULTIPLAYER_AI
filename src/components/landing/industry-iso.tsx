/** Abstract isometric tiles for industry use-cases — no stock photography. */
export function IndustryIso({
  kind,
  className = "",
}: {
  kind: "engineering" | "incident" | "legal" | "product" | "agency";
  className?: string;
}) {
  const stroke = "#F5F3EE";
  const muted = "#A8A59E";
  const accent = "#E85D33";

  return (
    <svg
      viewBox="0 0 160 110"
      className={`h-auto w-full ${className}`}
      aria-hidden
    >
      <rect width="160" height="110" fill="#0a0a0a" />
      {kind === "engineering" ? (
        <>
          <path
            d="M30 78 L80 48 L130 78 L80 108 Z"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path
            d="M50 66 L80 48 L110 66 L80 84 Z"
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
          />
          <path
            d="M45 40 L55 34 L65 40 M95 40 L105 34 L115 40"
            fill="none"
            stroke={muted}
            strokeWidth="1.3"
          />
        </>
      ) : null}
      {kind === "incident" ? (
        <>
          <path
            d="M80 28 L95 58 L80 88 L65 58 Z"
            fill="none"
            stroke={accent}
            strokeWidth="1.7"
          />
          <circle cx="80" cy="58" r="4" fill={accent} />
          <path
            d="M28 70 L52 56 L76 70 M84 70 L108 56 L132 70"
            fill="none"
            stroke={muted}
            strokeWidth="1.3"
          />
        </>
      ) : null}
      {kind === "legal" ? (
        <>
          <path
            d="M40 75 L80 52 L120 75 L80 98 Z"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path
            d="M62 48 C62 36 98 36 98 48 L98 60 L62 60 Z"
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
          />
          <circle cx="80" cy="72" r="3.5" fill={accent} />
        </>
      ) : null}
      {kind === "product" ? (
        <>
          <rect
            x="36"
            y="32"
            width="88"
            height="56"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <path
            d="M48 48 H112 M48 60 H96 M48 72 H104"
            fill="none"
            stroke={muted}
            strokeWidth="1.3"
          />
          <rect x="100" y="66" width="12" height="12" fill={accent} />
        </>
      ) : null}
      {kind === "agency" ? (
        <>
          <circle
            cx="58"
            cy="52"
            r="14"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <circle
            cx="102"
            cy="52"
            r="14"
            fill="none"
            stroke={muted}
            strokeWidth="1.5"
          />
          <path
            d="M72 52 H88"
            fill="none"
            stroke={accent}
            strokeWidth="1.7"
          />
          <path
            d="M40 82 H120"
            fill="none"
            stroke={muted}
            strokeWidth="1.2"
          />
        </>
      ) : null}
    </svg>
  );
}
