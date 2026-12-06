import Link from "next/link";

export function FlagRibbon() {
  return <div className="md-flag-bar" aria-hidden="true" />;
}

export function Brand({ compact = false }: { compact?: boolean }) {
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
            {!compact && (
              <span className="brand-sub">MARYLAND HALFTIME SHOW</span>
            )}
          </span>
        </Link>
        {!compact && (
          <span className="terps-tag" aria-hidden="true">
            FEAR THE TURTLE
          </span>
        )}
      </div>
    </header>
  );
}
