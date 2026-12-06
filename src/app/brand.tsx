import Link from "next/link";

export function Brand() {
  return (
    <header>
      <Link className="brand" href="/">
        <span className="brand-mark" aria-hidden="true">
          TR
        </span>
        <span>
          TERP<span className="gold">RALLY</span>
        </span>
      </Link>
    </header>
  );
}
