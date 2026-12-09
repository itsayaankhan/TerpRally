"use client";

import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ContinuousShotReceipt,
  ContinuousShotRequest,
  SessionState,
  ShotRequest,
} from "@/competition/contracts";
import type { PositionId } from "@/competition/clutch-time";
import { ClutchCourt } from "./clutch-court";
import { ChampionshipScorecard } from "./championship-scorecard";
import { ArcadeShell } from "./arcade-shell";
import {
  BucketBoard,
  BucketCourt,
  ContinuousBucketCourt,
} from "./bucket-court";
import { Brand, TestudoMascot } from "./brand";
import { post, requestData, RequestError } from "./session-client";
import { TerpTakes } from "./terp-takes";
import { WinnerConfetti } from "./winner-confetti";

export default function LobbyScreen({
  code,
  board = false,
}: {
  code: string;
  board?: boolean;
}) {
  const path = `/api/sessions/${encodeURIComponent(code)}`;
  const [latest, setLatest] = useState<{
    snapshot: SessionState;
    receivedAt: number;
    clockOffset: number;
  }>();
  const state = latest?.snapshot;
  const [connectionError, setConnectionError] = useState("");
  const [missing, setMissing] = useState(false);
  const [internalFailure, setInternalFailure] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [qr, setQr] = useState("");
  const [joinUrl, setJoinUrl] = useState("");
  const [tick, setTick] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pollPaused, setPollPaused] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const accept = useCallback((snapshot: SessionState) => {
    const receivedAt = performance.now();
    setLatest((current) => {
      if (
        current &&
        (snapshot.serverNow < current.snapshot.serverNow ||
          (current.snapshot.participant && !snapshot.participant) ||
          (current.snapshot.format === "legacyTrivia" &&
            snapshot.format === "legacyTrivia" &&
            current.snapshot.participant?.choiceIndex != null &&
            snapshot.participant?.choiceIndex == null) ||
          (current.snapshot.format === "arcade" &&
            snapshot.format === "arcade" &&
            ((current.snapshot.participant?.completedAttempts ?? 0) >
              (snapshot.participant?.completedAttempts ?? 0) ||
              (current.snapshot.clutch?.locked &&
                current.snapshot.clutch.ordinal === snapshot.clutch?.ordinal &&
                !snapshot.clutch.locked))))
      )
        return current;
      return {
        snapshot,
        receivedAt,
        clockOffset: Math.max(
          current?.clockOffset ?? -Infinity,
          Date.parse(snapshot.serverNow) - receivedAt,
        ),
      };
    });
    setTick(receivedAt);
    setConnectionError("");
    setPollPaused(false);
    setInternalFailure(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let poll: ReturnType<typeof setTimeout>;
    let failures = 0;
    let checking = false;
    let finished = false;
    async function refresh() {
      if (checking || finished) return;
      checking = true;
      try {
        const next = await requestData<SessionState>(
          path + (board ? "?view=board" : ""),
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) accept(next);
        failures = 0;
        finished = next.stage === "results";
      } catch (cause) {
        if (
          cause instanceof RequestError &&
          cause.status === 410 &&
          !controller.signal.aborted
        ) {
          finished = true;
          setCancelled(true);
        }
        if (!controller.signal.aborted) {
          failures += 1;
          if (
            !finished &&
            cause instanceof RequestError &&
            (cause.status === 404 || cause.status === 500)
          ) {
            finished = true;
            setMissing(cause.status === 404);
            setInternalFailure(cause.status === 500);
            setPollPaused(true);
          } else if (!finished && failures >= 3) {
            setPollPaused(true);
          }
          setConnectionError(
            cause instanceof Error ? cause.message : "Connection interrupted.",
          );
        }
      } finally {
        checking = false;
        if (!controller.signal.aborted && !finished) {
          poll = setTimeout(
            refresh,
            failures
              ? Math.min(6000, failures * 750)
              : document.hidden
                ? 2000
                : 1100 + Math.random() * 500,
          );
        }
      }
    }
    function reconnectOnReturn() {
      if (document.hidden || checking || finished) return;
      clearTimeout(poll);
      void refresh();
    }
    document.addEventListener("visibilitychange", reconnectOnReturn);
    window.addEventListener("online", reconnectOnReturn);
    void refresh();
    const timer = setInterval(() => setTick(performance.now()), 100);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", reconnectOnReturn);
      window.removeEventListener("online", reconnectOnReturn);
      clearTimeout(poll);
      clearInterval(timer);
    };
  }, [accept, board, path, refreshKey]);

  useEffect(() => {
    if (!board) return;
    let current = true;
    const url = new URL(
      `/play/${encodeURIComponent(code)}`,
      window.location.origin,
    ).href;
    void Promise.resolve()
      .then(async () => {
        if (current) setJoinUrl(url);
        const image = await QRCode.toDataURL(url, { width: 256 });
        if (current) setQr(image);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [board, code]);

  async function submit(action: "join" | "answer", payload: object) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      accept(
        await requestData<SessionState>(`${path}/${action}`, post(payload)),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    } finally {
      setPending(false);
    }
  }

  const seconds =
    latest && state?.stageEndsAt
      ? Math.max(
          0,
          Math.ceil(
            (Date.parse(state.stageEndsAt) -
              Date.parse(state.serverNow) -
              Math.max(0, tick - latest.receivedAt)) /
              1000,
          ),
        )
      : null;
  const event = state?.session.event;
  const stage = state?.stage;
  const heading =
    stage === "results"
      ? state?.format === "arcade"
        ? state.clutchTotalPositions
          ? state.fullRally
            ? "Three-game results"
            : "Two-game results"
          : "Bucket Blitz results"
        : "Archived trivia results"
      : stage === "trivia"
        ? "Know the Terps"
        : stage === "bucketBlitz"
          ? "Bucket Blitz"
          : "Halftime lobby";
  const legacy = state?.format === "legacyTrivia" ? state : undefined;
  const arcade = state?.format === "arcade" ? state : undefined;
  const question = legacy?.question;
  const bucketClock = useMemo(() => {
    if (
      !latest ||
      latest.snapshot.format !== "arcade" ||
      latest.snapshot.stage !== "bucketBlitz" ||
      !latest.snapshot.stageStartsAt ||
      !latest.snapshot.stageEndsAt
    )
      return undefined;
    return {
      startsAt: Date.parse(latest.snapshot.stageStartsAt),
      endsAt: Date.parse(latest.snapshot.stageEndsAt),
      serverAtReceipt: latest.clockOffset + latest.receivedAt,
      receivedAt: latest.receivedAt,
    };
  }, [latest]);
  const participant = state?.participant;

  async function shoot(shot: ShotRequest) {
    setError("");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const updated = await requestData<SessionState>(`${path}/shot`, {
          ...post(shot),
          timeoutMs: 30000,
        });
        accept(updated);
        return;
      } catch (cause) {
        if (
          attempt === 0 &&
          (!(cause instanceof RequestError) || cause.status >= 500)
        )
          continue;
        // A request may have committed even if its response was lost.
        const current = await requestData<SessionState>(path, {
          timeoutMs: 30000,
        }).catch(() => null);
        if (current) accept(current);
        if (
          current?.format === "arcade" &&
          current.participant?.lastShot?.id === shot.attemptId
        )
          return;
        if (current?.stage === "bucketBlitz")
          setError(
            cause instanceof RequestError
              ? cause.message
              : "Shot confirmation interrupted.",
          );
      }
    }
  }

  async function submitShot(
    shot: ContinuousShotRequest,
  ): Promise<ContinuousShotReceipt> {
    const payload = { ...post(shot), keepalive: true };
    try {
      return await requestData<ContinuousShotReceipt>(`${path}/shot`, {
        ...payload,
        timeoutMs: 30000,
      });
    } catch (error) {
      if (error instanceof RequestError && error.status < 500) throw error;
      return requestData<ContinuousShotReceipt>(`${path}/shot`, {
        ...payload,
        timeoutMs: 30000,
      });
    }
  }

  async function submitPlay(ordinal: number, positions: PositionId[]) {
    setError("");
    const payload = post({ ordinal, positions });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const updated = await requestData<SessionState>(`${path}/play`, {
          ...payload,
          timeoutMs: 30000,
        });
        accept(updated);
        return true;
      } catch (cause) {
        if (
          attempt === 0 &&
          (!(cause instanceof RequestError) || cause.status >= 500)
        )
          continue;
        const current = await requestData<SessionState>(path).catch(() => null);
        if (current) accept(current);
        if (
          current?.format === "arcade" &&
          current.clutch?.ordinal === ordinal
        ) {
          if (current.clutch.locked) return true;
          setError(
            cause instanceof RequestError
              ? cause.message
              : "Play confirmation interrupted. Try again.",
          );
        }
      }
    }
    return false;
  }

  if (cancelled || missing) {
    return (
      <ArcadeShell
        title={missing ? "Session not found" : "Session ended"}
        seconds={null}
        board={board}
        players={0}
      >
        <section className="arcade-transition">
          <p>
            {missing
              ? "Check the invitation code or ask the presenter for the current link."
              : "The operator ended this session."}
          </p>
          <Link href="/">Join another session</Link>
        </section>
      </ArcadeShell>
    );
  }

  const serverTime = latest
    ? Date.parse(latest.snapshot.serverNow) +
      Math.max(0, tick - latest.receivedAt)
    : 0;
  const nextClutchPlay =
    arcade?.clutch &&
    serverTime >= Date.parse(arcade.clutch.endsAt) &&
    arcade.clutch.ordinal + 1 < arcade.clutch.count;
  const expiredStage = arcade && (seconds === 0 || nextClutchPlay);
  if (pollPaused || expiredStage) {
    const championship =
      arcade?.stage === "takesOutro" ||
      (arcade?.stage === "clutchTime" && !nextClutchPlay && !arcade.fullRally);
    return (
      <ArcadeShell
        title={
          pollPaused
            ? internalFailure
              ? "Rally needs attention"
              : "Reconnect to TerpRally"
            : championship
              ? "Final Whistle"
              : "Next Up"
        }
        seconds={null}
        board={board}
        players={arcade?.participantCount ?? 0}
      >
        <section className="arcade-transition opening-show" aria-live="polite">
          <span className="show-stripe" aria-hidden="true" />
          <p>
            {pollPaused
              ? connectionError
              : championship
                ? "Preparing the championship…"
                : "Syncing the next play…"}
          </p>
          {pollPaused && (
            <button
              type="button"
              onClick={() => {
                setPollPaused(false);
                setInternalFailure(false);
                setConnectionError("");
                setRefreshKey((key) => key + 1);
              }}
            >
              {internalFailure ? "Check again" : "Reconnect"}
            </button>
          )}
        </section>
      </ArcadeShell>
    );
  }

  const revealSeconds =
    arcade?.championship && latest
      ? Math.ceil(
          (Date.parse(arcade.championship.revealAt) -
            Date.parse(arcade.serverNow) -
            Math.max(0, tick - latest.receivedAt)) /
            1000,
        )
      : 0;

  if (arcade && revealSeconds > 0) {
    return (
      <ArcadeShell
        title="Final Whistle"
        seconds={revealSeconds}
        board={board}
        players={arcade.participantCount}
      >
        <section className="arcade-transition opening-show">
          <span className="show-stripe" aria-hidden="true" />
          <p>All plays are in</p>
          <strong className="show-count" key={revealSeconds}>
            {revealSeconds}
          </strong>
          <p>Champion reveal</p>
        </section>
      </ArcadeShell>
    );
  }

  if (board && arcade?.championship && arcade.results) {
    return (
      <ArcadeShell
        title="Championship"
        seconds={null}
        board
        players={arcade.participantCount}
      >
        {arcade.championship.winner && <WinnerConfetti />}
        <section className="champion-reveal">
          <TestudoMascot size={68} className="champion-testudo" />
          <p className="show-kicker">TERPRALLY · HALFTIME FINAL</p>
          <h3>{arcade.championship.winner ?? "No eligible winner"}</h3>
          {arcade.championship.winner && (
            <p className="champion-reward-line">
              {arcade.session.event.reward}
            </p>
          )}
        </section>
        <ol className="podium podium-results" aria-label="Podium">
          {arcade.results
            .filter((row) => row.rank && row.rank <= 3)
            .map((row) => (
              <li key={row.rank} className={`podium-card place-${row.rank}`}>
                <strong className="podium-rank">#{row.rank}</strong>
                <span className="podium-name">{row.displayName}</span>
                <span className="podium-stat">
                  {((row.performance ?? 0) * 100).toFixed(1)}% rally score
                </span>
              </li>
            ))}
        </ol>
        {arcade.topTakes && arcade.topTakes.entries.length > 0 && (
          <section
            className="top-takes-showcase"
            aria-label="Crowd favorite takes"
          >
            <p className="show-kicker">CROWD FAVORITE TERP TAKES</p>
            <p className="top-takes-prompt">{arcade.topTakes.prompt}</p>
            <ol className="top-takes-list">
              {arcade.topTakes.entries.map((entry, idx) => (
                <li key={idx}>
                  <span className="top-take-rank">#{idx + 1}</span>
                  <div>
                    <blockquote>&ldquo;{entry.text}&rdquo;</blockquote>
                    <small>
                      — {entry.author}
                      {entry.comparisons > 0 &&
                        ` · ${entry.wins}/${entry.comparisons} crowd votes won`}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </ArcadeShell>
    );
  }

  if (!board && arcade?.championship && arcade.results) {
    const personal = arcade.results.find((row) => row.yours);
    const { winner, rewardReference, creativeScored } = arcade.championship;

    return (
      <ArcadeShell
        title="Championship results"
        seconds={null}
        board={false}
        players={arcade.participantCount}
      >
        {rewardReference && <WinnerConfetti />}
        <section className="champion-reveal">
          {rewardReference && (
            <TestudoMascot size={62} className="champion-testudo" />
          )}
          <p className="show-kicker">
            {rewardReference ? "FIRST PLACE CHAMPION" : "HALFTIME FINAL"}
          </p>
          <h3>
            {rewardReference
              ? "You’re the champion!"
              : winner
                ? `${winner} wins`
                : "No eligible winner"}
          </h3>
          {rewardReference && (
            <Link className="reward-cta-btn" href={`/play/${code}/reward`}>
              Open Your Reward &amp; Claim QR →
            </Link>
          )}
        </section>
        {personal && <ChampionshipScorecard rally={arcade} player={personal} />}
        {arcade.fullRally && !creativeScored && (
          <p className="rules">
            Voting coverage was too low. Bucket Blitz and Clutch Time determined
            placement.
          </p>
        )}
        {arcade.topTakes && arcade.topTakes.entries.length > 0 && (
          <section
            className="top-takes-showcase"
            aria-label="Crowd favorite takes"
          >
            <p className="show-kicker">CROWD FAVORITE TERP TAKES</p>
            <p className="top-takes-prompt">{arcade.topTakes.prompt}</p>
            <ol className="top-takes-list">
              {arcade.topTakes.entries.map((entry, idx) => (
                <li key={idx}>
                  <span className="top-take-rank">#{idx + 1}</span>
                  <div>
                    <blockquote>&ldquo;{entry.text}&rdquo;</blockquote>
                    <small>
                      — {entry.author}
                      {entry.comparisons > 0 &&
                        ` · ${entry.wins}/${entry.comparisons} crowd votes won`}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </ArcadeShell>
    );
  }

  if (arcade?.stage === "lobby" && seconds !== null) {
    return (
      <ArcadeShell
        title="Halftime Show"
        seconds={seconds}
        board={board}
        players={arcade.participantCount}
      >
        <section className="arcade-transition opening-show">
          <span className="show-stripe" aria-hidden="true" />
          <p>First up · Bucket Blitz</p>
          <strong className="show-count" key={seconds}>
            {seconds || "GO"}
          </strong>
          <p>Swipe up from the ball. Aim for the rim.</p>
        </section>
      </ArcadeShell>
    );
  }

  if (arcade?.takes) {
    return (
      <ArcadeShell
        title="Terp Takes"
        seconds={seconds}
        board={board}
        players={arcade.participantCount}
      >
        <TerpTakes
          takes={arcade.takes}
          stage={arcade.stage}
          path={path}
          board={board}
          joined={Boolean(arcade.participant)}
          nextGame={arcade.nextGame}
        />
      </ArcadeShell>
    );
  }

  if (arcade?.bucket && arcade.stage === "bucketBlitz") {
    return (
      <ArcadeShell
        title="Bucket Blitz"
        seconds={arcade.stage === "bucketBlitz" ? seconds : 0}
        board={board}
        players={arcade.participantCount}
      >
        {board ? (
          <BucketBoard activity={arcade.bucket} clock={bucketClock} />
        ) : arcade.participant && arcade.bucket.continuousHoop ? (
          <ContinuousBucketCourt
            player={arcade.participant}
            hoop={arcade.bucket.continuousHoop}
            deadline={
              latest && arcade.stageEndsAt
                ? latest.receivedAt +
                  Date.parse(arcade.stageEndsAt) -
                  Date.parse(arcade.serverNow)
                : 0
            }
            clock={bucketClock}
            submit={submitShot}
          />
        ) : arcade.participant ? (
          <BucketCourt
            player={arcade.participant}
            totalAttempts={arcade.bucket.totalAttempts}
            slot={arcade.bucket.slot}
            deadline={
              arcade.stage === "bucketBlitz" && arcade.stageEndsAt && latest
                ? latest.receivedAt +
                  Date.parse(arcade.bucket.slot?.endsAt ?? arcade.stageEndsAt) -
                  Date.parse(arcade.serverNow)
                : 0
            }
            expired={arcade.stage !== "bucketBlitz" || seconds === 0}
            shoot={shoot}
          />
        ) : (
          <p>Registration has closed.</p>
        )}
        {(error || connectionError) && (
          <p className="arcade-error" role="status">
            {error || connectionError}
          </p>
        )}
      </ArcadeShell>
    );
  }

  if (arcade?.stage === "transition") {
    return (
      <ArcadeShell
        title="Up next"
        seconds={seconds}
        board={board}
        players={arcade.participantCount}
      >
        <section className="arcade-transition">
          <span className="arcade-transition-ball" aria-hidden="true">
            ◆
          </span>
          <p className="show-kicker">BUZZER · ROUND COMPLETE</p>
          {!board && arcade.participant && arcade.nextGame !== "terpTakes" && (
            <p className="transition-score-pill">
              Bucket Blitz:{" "}
              <strong>
                {arcade.participant.baskets}{" "}
                {arcade.participant.baskets === 1 ? "basket" : "baskets"}
              </strong>
            </p>
          )}
          <h2>
            {arcade.nextGame === "terpTakes" ? "Terp Takes" : "Clutch Time"}
          </h2>
          <strong className="show-count" key={seconds}>
            {seconds || "GO"}
          </strong>
          <p>
            {arcade.nextGame === "terpTakes"
              ? "Write your best take. Then vote for the funniest."
              : "Watch the play. Remember the passes. Recreate the sequence."}
          </p>
          {event && (
            <p className="sponsor-strip">
              <span>PLAYING FOR</span>
              <strong>{event.reward}</strong>
            </p>
          )}
        </section>
      </ArcadeShell>
    );
  }

  if (arcade?.stage === "clutchTime" && !arcade.clutch) {
    return (
      <ArcadeShell
        title="Clutch Time"
        seconds={seconds}
        board={board}
        players={arcade.participantCount}
      >
        <section className="arcade-transition" role="status">
          <p>
            The scheduled play is unavailable. Stay here for the championship.
          </p>
        </section>
      </ArcadeShell>
    );
  }
  if (arcade?.stage === "clutchTime" && arcade.clutch) {
    return (
      <ArcadeShell
        title="Clutch Time"
        seconds={seconds}
        board={board}
        players={arcade.participantCount}
      >
        <ClutchCourt
          key={arcade.clutch.ordinal}
          draftKey={
            board
              ? undefined
              : `terprally.memory.${code}.${arcade.clutch.ordinal}`
          }
          play={arcade.clutch}
          now={latest ? latest.clockOffset + tick : serverTime}
          board={board}
          submit={arcade.participant && !board ? submitPlay : undefined}
        />
        {(error || connectionError) && (
          <p className="arcade-error" role="status">
            {error || connectionError}
          </p>
        )}
      </ArcadeShell>
    );
  }

  return (
    <main
      className={
        board
          ? `shell board${stage === "lobby" ? " stadium-lobby" : ""}`
          : "shell rally-lobby"
      }
    >
      <Brand />
      {board && stage === "lobby" && (
        <button
          className="board-fullscreen"
          type="button"
          onClick={() => {
            void document.documentElement.requestFullscreen?.().catch(() => {});
          }}
        >
          Enter fullscreen
        </button>
      )}
      <section
        className={
          stage === "bucketBlitz"
            ? "matchup matchup-live"
            : board
              ? "matchup"
              : "matchup player-matchup"
        }
      >
        <div className="match-meta">
          <span className="eyebrow">MARYLAND BASKETBALL</span>
          <span className="demo">SIMULATED GAME</span>
        </div>
        <h1>
          {stage === "bucketBlitz"
            ? "BUCKET BLITZ"
            : (arcade?.session.title ?? "MARYLAND")}
          {event && stage !== "bucketBlitz" && (
            <span className="opponent">MARYLAND VS {event.opponent}</span>
          )}
        </h1>
        {event && stage !== "bucketBlitz" && (
          <p className="game-time">
            {new Intl.DateTimeFormat("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "America/New_York",
            }).format(new Date(event.tipoffAt))}{" "}
            ET · {event.venue}
          </p>
        )}
        <div className="phase-strip">
          <span>
            <span className="dot" aria-hidden="true" />
            {heading}
          </span>
          {seconds !== null && (
            <span className="clock">
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
            </span>
          )}
        </div>
      </section>
      <section className="lobby">
        <div className="lobby-heading">
          <h2>{heading}</h2>
          {state && (
            <span className="count">{state.participantCount} joined</span>
          )}
        </div>
        {connectionError && (
          <p className="notice" role="status">
            {connectionError} <Link href="/">Enter a different code</Link>
          </p>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {event && (
          <p className="reward">
            {event.reward}
            <br />
            <small>{event.rewardNote}</small>
          </p>
        )}
        {state && stage === "lobby" && (
          <>
            <p className="join-code-banner">
              <span>Join code</span>
              <strong>{state.session.code}</strong>
            </p>
            {board && joinUrl && (
              <div className="share">
                {qr && (
                  <div className="qr-card">
                    <Image
                      src={qr}
                      alt="Scan to join TerpRally"
                      width={256}
                      height={256}
                      unoptimized
                    />
                    <span>SCAN TO PLAY</span>
                  </div>
                )}
                <a href={joinUrl}>{joinUrl}</a>
              </div>
            )}
            {!board &&
              (participant ? (
                <p className="notice" role="status">
                  {participant.displayName}, you’re in.{" "}
                  {seconds === null
                    ? "Waiting for the presenter."
                    : "Play starts when the countdown ends."}
                </p>
              ) : (
                <form
                  className="notice"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submit("join", { displayName: name });
                  }}
                >
                  <p className="rules">
                    {arcade?.championshipDemo
                      ? arcade.fullRally
                        ? "Play the objective games and take part in Terp Takes when voting counts to qualify."
                        : "Submit in both games to qualify for the example reward."
                      : "Practice results show your baskets and remembered passes."}
                  </p>
                  {arcade?.championshipDemo && (
                    <details className="demo-rules">
                      <summary>How to win</summary>
                      <p>
                        {arcade.fullRally
                          ? `Bucket Blitz counts for ${arcade.championshipWeights?.basketball ?? 40}%, Clutch Time for ${arcade.championshipWeights?.memory ?? 30}%, and Terp Takes for ${arcade.championshipWeights?.creativity ?? 30}%. Submit a shot, a memory play, a take, and a vote if assigned. If voting coverage is too low, the objective weights are scaled to 100% for everyone.`
                          : "Basketball and memory are weighted four to three. Play both to qualify."}
                        {
                          " Ties go to combined objective performance, more baskets, more perfect plays, then better made-shot precision. A secure draw resolves any remaining tie."
                        }
                      </p>
                    </details>
                  )}
                  <label htmlFor="name">Display name</label>
                  <div className="join-fields">
                    <input
                      id="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      required
                      minLength={2}
                      maxLength={48}
                    />
                    <button disabled={pending}>Join competition</button>
                  </div>
                </form>
              ))}
          </>
        )}
        {arcade?.stage === "results" && arcade.results && (
          <>
            <p className="rules">Development results. No prize was assigned.</p>
            {arcade.results.length === 0 ? (
              <p>No participants joined.</p>
            ) : (
              <ul className="results bucket-results">
                {arcade.results.map((result, index) => (
                  <li key={index}>
                    <strong>
                      {result.rank && `#${result.rank} · `}
                      {result.displayName}
                      {result.yours ? " (you)" : ""}
                    </strong>
                    <span>
                      {result.baskets}
                      {arcade.bucket?.totalAttempts != null &&
                        `/${arcade.bucket.totalAttempts}`}{" "}
                      {result.baskets === 1 &&
                      arcade.bucket?.totalAttempts == null
                        ? "basket"
                        : "baskets"}
                      {result.performance !== undefined && (
                        <strong className="result-clutch">
                          {(result.performance * 100).toFixed(1)}% overall
                        </strong>
                      )}
                      {result.creativePerformance !== undefined && (
                        <span className="result-clutch">
                          {(result.creativePerformance * 100).toFixed(1)}%
                          creative
                        </span>
                      )}
                      {result.clutch && (
                        <span className="result-clutch">
                          {result.clutch.correctPositions}/
                          {arcade.clutchTotalPositions} remembered
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {stage === "trivia" && question && legacy && (
          <>
            <p className="eyebrow">QUESTION 1 OF 1</p>
            <p className="question">{question.prompt}</p>
            {board ? (
              <ol className="choices">
                {question.choices.map((option) => (
                  <li key={option}>{option}</li>
                ))}
              </ol>
            ) : legacy.participant ? (
              legacy.participant.choiceIndex !== null ? (
                <p role="status" className="notice">
                  Answer locked ·{" "}
                  {question.choices[legacy.participant.choiceIndex]}
                </p>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (choice !== null)
                      void submit("answer", { choiceIndex: choice });
                  }}
                >
                  <fieldset className="choices">
                    <legend>Select one answer</legend>
                    {question.choices.map((option, index) => (
                      <label key={option}>
                        <input
                          type="radio"
                          name="choice"
                          checked={choice === index}
                          onChange={() => setChoice(index)}
                        />{" "}
                        {option}
                      </label>
                    ))}
                  </fieldset>
                  <div className="join-fields">
                    <button
                      disabled={pending || choice === null || seconds === 0}
                    >
                      Lock answer
                    </button>
                  </div>
                </form>
              )
            ) : (
              <p>Registration has closed.</p>
            )}
          </>
        )}
        {stage === "results" && legacy?.results && (
          <>
            {question && "correctIndex" in question && (
              <p>Correct answer · {question.choices[question.correctIndex]}</p>
            )}
            {legacy.results.length === 0 ? (
              <p>No participants joined.</p>
            ) : (
              <ul className="results">
                {legacy.results.map((result, index) => (
                  <li key={index}>
                    <span>
                      {result.placement}
                      {result.tied ? " (tie)" : ""}
                    </span>
                    <strong>
                      {result.displayName}
                      {result.yours ? " (you)" : ""}
                    </strong>
                    <span>{result.score} pts</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </main>
  );
}
