"use client";

import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import type { SessionState } from "@/competition/contracts";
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
  const accept = useCallback((snapshot: SessionState) => {
    const receivedAt = performance.now();
    setLatest((current) => {
      if (
        current &&
        (snapshot.serverNow < current.snapshot.serverNow ||
          (current.snapshot.participant && !snapshot.participant) ||
          (current.snapshot.participant?.choiceIndex != null &&
            snapshot.participant?.choiceIndex == null))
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
      ? "Championship results"
      : stage === "trivia"
        ? "Know the Terps"
        : "Halftime lobby";
  const question = state?.question;
  const participant = state?.participant;

  return (
    <main className={board ? "shell board" : "shell"}>
      <Brand />
      <section className="matchup">
        <div className="match-meta">
          <span className="eyebrow">MARYLAND BASKETBALL</span>
          <span className="demo">SIMULATED GAME</span>
        </div>
        <h1>
          MARYLAND
          {event && <span className="opponent">VS {event.opponent}</span>}
        </h1>
        {event && (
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
            <p>
              Join code <strong className="gold">{state.session.code}</strong>
            </p>
            {board && joinUrl && (
              <div className="share">
                {qr && (
                  <Image
                    src={qr}
                    alt="Scan to join TerpRally"
                    width={192}
                    height={192}
                    unoptimized
                  />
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
                    : "Trivia starts when the countdown ends."}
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
                    This demo awards shared places for equal scores. In the full
                    competition, exact ties after the scoring criteria are
                    resolved by a secure random draw.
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
            {board && (
              <ul className="roster">
                {state.participants.map(({ displayName }, index) => (
                  <li key={index}>{displayName}</li>
                ))}
              </ul>
            )}
          </>
        )}
        {stage === "trivia" && question && (
          <>
            <p className="eyebrow">QUESTION 1 OF 1</p>
            <p className="question">{question.prompt}</p>
            {board ? (
              <ol className="choices">
                {question.choices.map((option) => (
                  <li key={option}>{option}</li>
                ))}
              </ol>
            ) : participant ? (
              participant.choiceIndex !== null ? (
                <p role="status" className="notice">
                  Answer locked · {question.choices[participant.choiceIndex]}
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
        {stage === "results" && state?.results && (
          <>
            {question && "correctIndex" in question && (
              <p>Correct answer · {question.choices[question.correctIndex]}</p>
            )}
            {state.results.length === 0 ? (
              <p>No participants joined.</p>
            ) : (
              <ul className="results">
                {state.results.map((result, index) => (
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
