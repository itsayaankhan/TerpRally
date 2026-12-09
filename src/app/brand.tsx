import Link from "next/link";

export function FlagRibbon() {
  return <div className="md-flag-bar" aria-hidden="true" />;
}

export function TestudoMascot({
  size = 56,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 96 72"
      width={size}
      height={Math.round((size * 72) / 96)}
      className={className}
      role="img"
      aria-label="Testudo the Maryland Terrapin"
    >
      {/* Back legs */}
      <ellipse
        cx="26"
        cy="58"
        rx="9"
        ry="6"
        fill="#2A2A32"
        stroke="#FFD520"
        strokeWidth="2"
      />
      <ellipse
        cx="64"
        cy="58"
        rx="9"
        ry="6"
        fill="#2A2A32"
        stroke="#FFD520"
        strokeWidth="2"
      />
      {/* Tail */}
      <path
        d="M12 46L4 51L14 52Z"
        fill="#FFD520"
        stroke="#000000"
        strokeWidth="1.5"
      />
      {/* Main Diamondback Shell */}
      <path
        d="M14 48C14 23 30 12 46 12C62 12 74 24 75 48Z"
        fill="#CE1126"
        stroke="#FFD520"
        strokeWidth="3"
      />
      {/* Diamondback geometric shell pattern */}
      <polygon
        points="46,17 56,28 46,38 36,28"
        fill="#FFD520"
        stroke="#000000"
        strokeWidth="2"
      />
      <polygon
        points="29,28 38,38 28,45 19,38"
        fill="#111116"
        stroke="#FFD520"
        strokeWidth="1.6"
      />
      <polygon
        points="63,28 71,38 62,45 53,38"
        fill="#111116"
        stroke="#FFD520"
        strokeWidth="1.6"
      />
      {/* Bold M on shell */}
      <path
        d="M41 32V24H43.6L46 27.6L48.4 24H51V32H48.6V27.6L46 31.2L43.4 27.6V32H41Z"
        fill="#000000"
      />
      {/* Shell rim */}
      <path
        d="M12 48H77"
        stroke="#FFD520"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* Fierce Testudo Head */}
      <path
        d="M72 39C79 34 89 35 91 42C93 48 86 53 77 52L70 49Z"
        fill="#FFD520"
        stroke="#000000"
        strokeWidth="2.2"
      />
      {/* Fierce brow & eye */}
      <path
        d="M77 39L86 41"
        stroke="#000000"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="82" cy="43" r="2.2" fill="#CE1126" />
      <path
        d="M80 48L89 47"
        stroke="#000000"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <header className="site-header">
      <FlagRibbon />
      <div className="brand-row">
        <Link className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" width="28" height="28" fill="none">
              <path
                d="M20 3L35 9.5V21C35 29.4 28.6 35.4 20 38C11.4 35.4 5 29.4 5 21V9.5L20 3Z"
                fill="#CE1126"
                stroke="#FFD520"
                strokeWidth="2.4"
              />
              <path
                d="M11 26V14H15.2L20 20.6L24.8 14H29V26H25.2V19.7L20 26.2L14.8 19.7V26H11Z"
                fill="#FFFFFF"
              />
            </svg>
          </span>
          <span className="brand-wordmark">
            <span className="brand-title">
              TERP<span className="gold">RALLY</span>
            </span>
            <span className="brand-sub">MARYLAND HALFTIME SHOW</span>
          </span>
        </Link>
        <span className="terps-tag" aria-hidden="true">
          <TestudoMascot size={26} />
          FEAR THE TURTLE
        </span>
      </div>
    </header>
  );
}
