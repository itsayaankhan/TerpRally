import type { ReactNode } from "react";

export function ArcadeShell({
  title,
  seconds,
  board,
  players,
  children,
}: {
  title: string;
  seconds: number | null;
  board: boolean;
  players: number;
  children: ReactNode;
}) {
  return (
    <main className={board ? "arcade arcade-board" : "arcade"}>
      <header className="arcade-header">
        <div>
          <span className="arcade-brand">
            TERP<span>RALLY</span>
          </span>
          <h1>{title}</h1>
        </div>
        <span
          className="arcade-clock"
          data-buzzer={seconds !== null && seconds <= 5 ? "near" : undefined}
          aria-label="Round time remaining"
        >
          {seconds === null
            ? "—"
            : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
        </span>
      </header>
      {board && <p className="arcade-audience">{players} players</p>}
      {children}
    </main>
  );
}
