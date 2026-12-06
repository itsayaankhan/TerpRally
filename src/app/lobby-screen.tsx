"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import type {
  ApiError,
  JoinRequest,
  Lobby,
  Stage,
} from "@/competition/contracts";

const stageLabels: Record<Stage, string> = {
  lobby: "Pregame lobby",
  trivia: "Maryland trivia",
  creativeSubmission: "Creative challenge",
  creativeVoting: "Crowd voting",
  player: "Guess the player",
  tiebreaker: "Tiebreaker",
  results: "Competition ended",
};

async function loadLobby(path: string, options?: RequestInit): Promise<Lobby> {
  const response = await fetch(path, { cache: "no-store", ...options });
  const data = (await response.json()) as Lobby | ApiError;
  if (!response.ok || "error" in data) {
    throw new Error(
      "error" in data ? data.error : "The lobby is temporarily unavailable.",
    );
  }
  return data;
}

export default function LobbyScreen() {
  const [lobby, setLobby] = useState<Lobby>();
  const [displayName, setDisplayName] = useState("");
  const [connectionError, setConnectionError] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);
  const [tick, setTick] = useState(0);
  const [clockOffset, setClockOffset] = useState(0);
  const lastSnapshot = useRef(0);

  function accept(snapshot: Lobby) {
    const serverTime = Date.parse(snapshot.serverNow);
    if (serverTime < lastSnapshot.current) return;
    lastSnapshot.current = serverTime;
    const now = Date.now();
    setClockOffset(serverTime - now);
    setTick(now);
    setLobby(snapshot);
    setConnectionError(false);
  }

  useEffect(() => {
    const controller = new AbortController();
    let nextPoll: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const snapshot = await loadLobby("/api/events/demo", {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) accept(snapshot);
      } catch {
        if (!controller.signal.aborted) setConnectionError(true);
      } finally {
        if (!controller.signal.aborted) nextPoll = setTimeout(refresh, 2000);
      }
    }
    void refresh();
    const clock = setInterval(() => setTick(Date.now()), 250);
    return () => {
      controller.abort();
      clearTimeout(nextPoll);
      clearInterval(clock);
    };
  }, []);

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joining) return;
    setJoinError("");
    setJoining(true);
    const payload: JoinRequest = { displayName };
    try {
      accept(
        await loadLobby("/api/events/demo/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Unable to join.");
    } finally {
      setJoining(false);
    }
  }

  const seconds = lobby?.stageEndsAt
    ? Math.max(
        0,
        Math.ceil((Date.parse(lobby.stageEndsAt) - tick - clockOffset) / 1000),
      )
    : null;
  const time =
    lobby &&
    new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/New_York",
    }).format(new Date(lobby.event.tipoffAt));

  return (
    <main className="shell">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">
          TR
        </span>
        <span>
          TERP<span className="gold">RALLY</span>
        </span>
      </header>
      <section className="matchup" aria-labelledby="matchup-title">
        <div className="match-meta">
          <span className="eyebrow">MARYLAND BASKETBALL</span>
          {lobby?.event.simulated && (
            <span className="demo">SIMULATED GAME</span>
          )}
        </div>
        <h1 id="matchup-title">
          MARYLAND
          <span className="opponent">VS {lobby?.event.opponent ?? "—"}</span>
        </h1>
        {time && (
          <p className="game-time">
            {time} ET · {lobby.event.venue}
          </p>
        )}
        <div className="phase-strip">
          <span>
            <span className="dot" aria-hidden="true" />
            {lobby ? stageLabels[lobby.stage] : "Connecting to lobby"}
          </span>
          <span
            className="clock"
            aria-label={
              seconds === null ? undefined : `${seconds} seconds remaining`
            }
          >
            {seconds === null
              ? "—:—"
              : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
          </span>
        </div>
      </section>
      <section className="lobby" aria-labelledby="lobby-title">
        <div className="lobby-heading">
          <h2 id="lobby-title">Halftime lobby</h2>
          {lobby && (
            <span className="count">{lobby.participantCount} joined</span>
          )}
        </div>
        {lobby && <p className="reward">{lobby.event.reward}</p>}
        {connectionError && (
          <p role="status" className="notice">
            Connection interrupted. Reconnecting…
          </p>
        )}
        {lobby?.participant ? (
          <p role="status" className="notice">
            {lobby.participant.displayName}, you’re in.{" "}
            {lobby.stage === "lobby"
              ? "Keep this link for halftime."
              : "Gameplay is pending in this foundation build."}
          </p>
        ) : lobby?.stage === "lobby" ? (
          <form onSubmit={join}>
            <label htmlFor="display-name">Display name</label>
            <div className="join-fields">
              <input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                minLength={2}
                maxLength={24}
                autoComplete="nickname"
              />
              <button disabled={joining || connectionError}>
                {joining ? "Joining…" : "Join halftime"}
              </button>
            </div>
            {joinError && (
              <p role="alert" className="notice">
                {joinError}
              </p>
            )}
          </form>
        ) : (
          lobby && <p className="notice">Registration has closed.</p>
        )}
        <p className="rules">
          Play solo through trivia, a crowd-voted creative challenge, and Guess
          the Player. Highest combined score wins. Ties use objective scores and
          numerical estimates.
        </p>
      </section>
    </main>
  );
}
