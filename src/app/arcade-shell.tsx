import type { ReactNode } from "react";
import { FlagRibbon } from "./brand";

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
  const urgent = seconds !== null && seconds > 0 && seconds <= 5;
  return (
    <main className={board ? "arcade arcade-board" : "arcade"}>
      <FlagRibbon />
      <header className="arcade-header">
        <div>
          <span className="arcade-brand">
            <span className="live-dot" aria-hidden="true" />
            MARYLAND · TERP<span>RALLY</span>
          </span>
          <h1>{title}</h1>
        </div>
        <span
          className={
            urgent ? "arcade-clock arcade-clock-urgent" : "arcade-clock"
          }
          aria-label="Round time remaining"
        >
          {seconds === null
            ? "—"
            : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
        </span>
      </header>
      {board && (
        <p className="arcade-audience">
          <span className="audience-pill">{players} TERPS PLAYING LIVE</span>
        </p>
      )}
      {children}
    </main>
  );
}
