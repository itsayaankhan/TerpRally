"use client";

import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import type { SessionState, ShotRequest } from "@/competition/contracts";
import type { PositionId } from "@/competition/clutch-time";
import { ClutchCourt } from "./clutch-court";
import { ArcadeShell } from "./arcade-shell";
import { BucketBoard, BucketCourt } from "./bucket-court";
import { Brand } from "./brand";
import { post, requestData } from "./session-client";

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
  }>();
  const state = latest?.snapshot;
  const [connectionError, setConnectionError] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [qr, setQr] = useState("");
  const [joinUrl, setJoinUrl] = useState("");
  const [tick, setTick] = useState(0);
  const [bucketFlight, setBucketFlight] = useState(false);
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
            (current.snapshot.participant?.completedAttempts ?? 0) >
              (snapshot.participant?.completedAttempts ?? 0)))
      )
        return current;
      return { snapshot, receivedAt };
    });
    setTick(receivedAt);
    setConnectionError("");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let poll: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const next = await requestData<SessionState>(
          path + (board ? "?view=board" : ""),
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) accept(next);
      } catch (cause) {
        if (!controller.signal.aborted)
          setConnectionError(
            cause instanceof Error ? cause.message : "Connection interrupted.",
          );
      } finally {
        if (!controller.signal.aborted) poll = setTimeout(refresh, 1000);
      }
    }
    void refresh();
    const timer = setInterval(() => setTick(performance.now()), 250);
    return () => {
      controller.abort();
      clearTimeout(poll);
      clearInterval(timer);
    };
  }, [accept, board, path]);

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
          ? "Two-game results"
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
  const participant = state?.participant;

  async function shoot(shot: ShotRequest) {
    setError("");
    try {
      const updated = await requestData<SessionState>(
        `${path}/shot`,
        post(shot),
      );
      accept(updated);
      if (
        updated.format === "arcade" &&
        updated.participant?.lastShot?.id === shot.attemptId
      ) {
        return updated.participant.lastShot;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    }
  }

  async function submitPlay(ordinal: number, positions: PositionId[]) {
    setError("");
    try {
      const updated = await requestData<SessionState>(
        `${path}/play`,
        post({ ordinal, positions }),
      );
      accept(updated);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
      return false;
    }
  }

  if (arcade?.bucket && (arcade.stage === "bucketBlitz" || bucketFlight)) {
    return (
      <ArcadeShell
        title="Bucket Blitz"
        seconds={arcade.stage === "bucketBlitz" ? seconds : 0}
        board={board}
        players={arcade.participantCount}
      >
        {board ? (
          <BucketBoard activity={arcade.bucket} />
        ) : arcade.participant ? (
          <BucketCourt
            player={arcade.participant}
            totalAttempts={arcade.bucket.totalAttempts}
            deadline={
              arcade.stage === "bucketBlitz" && arcade.stageEndsAt && latest
                ? latest.receivedAt +
                  Date.parse(arcade.stageEndsAt) -
                  Date.parse(arcade.serverNow)
                : 0
            }
            expired={arcade.stage !== "bucketBlitz" || seconds === 0}
            onFlightChange={setBucketFlight}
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
          <span className="transition-kicker">
            ROUND 1 COMPLETE · BUCKET BLITZ
          </span>
          {arcade.participant && (
            <p className="transition-score-pill">
              Your score:{" "}
              <strong>
                {arcade.participant.baskets}{" "}
                {arcade.participant.baskets === 1 ? "basket" : "baskets"}
              </strong>
            </p>
          )}
          <h2>Clutch Time</h2>
          <p>
            Watch the Maryland play unfold on the hardwood, then tap the court
            spots in exact order.
          </p>
          <div
            className="transition-steps"
            aria-label="How to play Clutch Time"
          >
            <span>
              <strong>01</strong> Watch
            </span>
            <span>
              <strong>02</strong> Remember
            </span>
            <span>
              <strong>03</strong> Tap in order
            </span>
          </div>
        </section>
      </ArcadeShell>
    );
  }

  if (arcade?.stage === "clutchTime" && arcade.clutch) {
    const now =
      Date.parse(arcade.serverNow) +
      Math.max(0, tick - (latest?.receivedAt ?? tick));
    return (
      <ArcadeShell
        title="Clutch Time"
        seconds={seconds}
        board={board}
        players={arcade.participantCount}
      >
        <ClutchCourt
          key={arcade.clutch.ordinal}
          play={arcade.clutch}
          now={now}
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
    <main className={board ? "shell board" : "shell"}>
      <Brand />
      <section
        className={stage === "bucketBlitz" ? "matchup matchup-live" : "matchup"}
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
              <span>JOIN CODE</span>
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
                    {arcade?.clutchTotalPositions
                      ? "Make as many baskets as you can before time runs out, then play Clutch Time."
                      : "Each player gets the same shots. Made baskets determine the round result."}
                    {" This demo does not award a prize."}
                  </p>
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
              <>
                <div className="podium" aria-label="Top three podium">
                  {arcade.results.slice(0, 3).map((result, index) => (
                    <article
                      key={index}
                      className={`podium-card place-${index + 1}`}
                    >
                      <span className="podium-rank">
                        {index === 0
                          ? "#1 CHAMPION"
                          : index === 1
                            ? "#2 RUNNER-UP"
                            : "#3 PODIUM"}
                      </span>
                      <strong className="podium-name">
                        {result.displayName}
                        {result.yours ? " (you)" : ""}
                      </strong>
                      <span className="podium-stat">
                        {result.baskets}
                        {arcade.bucket?.totalAttempts != null &&
                          `/${arcade.bucket.totalAttempts}`}{" "}
                        {result.baskets === 1 &&
                        arcade.bucket?.totalAttempts == null
                          ? "basket"
                          : "baskets"}
                        {result.clutch &&
                          ` · ${result.clutch.correctPositions}/${arcade.clutchTotalPositions} remembered`}
                      </span>
                    </article>
                  ))}
                </div>
                <ul className="results bucket-results">
                  {arcade.results.map((result, index) => (
                    <li
                      key={index}
                      className={result.yours ? "result-yours" : undefined}
                    >
                      <span className="rank-num">#{index + 1}</span>
                      <strong>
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
              </>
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
