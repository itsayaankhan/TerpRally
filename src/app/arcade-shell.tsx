"use client";

import { useState, type ReactNode } from "react";
import { isMuted, setMuted } from "./arcade-audio";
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
  const [muted, setMutedState] = useState(() => isMuted());
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };
  const calmPhase =
    title === "Up next" ||
    title === "Halftime show" ||
    title === "Final whistle";
  const playerLabel = players === 1 ? "TERP" : "TERPS";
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
        <div className="arcade-header-right">
          {!board && (
            <button
              type="button"
              className="sound-toggle"
              onClick={toggleMute}
              aria-label={muted ? "Unmute game audio" : "Mute game audio"}
              aria-pressed={!muted}
              title={muted ? "Sound off" : "Sound on"}
            >
              {muted ? "SFX OFF" : "SFX ON"}
            </button>
          )}
          <span
            className="arcade-clock"
            data-buzzer={
              !calmPhase && seconds !== null && seconds > 0 && seconds <= 5
                ? "near"
                : undefined
            }
            aria-label="Round time remaining"
          >
            {seconds === null
              ? "—"
              : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
          </span>
        </div>
      </header>
      {board && (
        <p className="arcade-audience">
          <span className="audience-pill">
            {seconds === null
              ? `${players} ${playerLabel} · FINAL`
              : `${players} ${playerLabel} PLAYING LIVE`}
          </span>
        </p>
      )}
      {children}
    </main>
  );
}
