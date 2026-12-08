"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CreatedSession, SessionState } from "@/competition/contracts";
import { demonstration } from "@/competition/defaults";
import { Brand } from "../brand";
import { post, requestData, RequestError } from "../session-client";

const headers = { "X-TerpRally-Presenter": "1" };
const activeKey = "terprally.activeSession";

function operatorPost(body: object): RequestInit {
  return {
    ...post(body),
    headers: { ...headers, "Content-Type": "application/json" },
  };
}

export default function Presenter() {
  const [token, setToken] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [code, setCode] = useState("");
  const [state, setState] = useState<SessionState>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [restoreError, setRestoreError] = useState("");
  const [copied, setCopied] = useState(false);
  const invite = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void requestData("/api/presenter", { headers, signal: controller.signal })
      .then(() => {
        if (controller.signal.aborted) return;
        setAuthorized(true);
        try {
          setCode(localStorage.getItem(activeKey) ?? "");
        } catch {}
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!code || !authorized) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let finished = false;
      try {
        const next = await requestData<SessionState>(
          `/api/sessions/${code}?view=operator`,
          { headers, signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setRestoreError("");
          setState((current) =>
            current?.session.code === code && current.serverNow > next.serverNow
              ? current
              : next,
          );
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          finished =
            cause instanceof RequestError && [404, 410].includes(cause.status);
          if (finished) setState(undefined);
          setRestoreError(
            finished
              ? "The previous session has ended or is unavailable. Create an event to start a new rally."
              : "The session check was interrupted. Retrying…",
          );
        }
      } finally {
        if (!controller.signal.aborted && !finished)
          timer = setTimeout(refresh, 1000);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [authorized, code]);

  async function operate(action: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Presenter action failed.";
      if (message === "Operator authorization required.") setAuthorized(false);
      setError(message);
    } finally {
      setPending(false);
    }
  }

  const active = state?.session.code === code ? state : undefined;
  const started =
    active && (active.stage !== "lobby" || active.stageEndsAt !== null);
  const joinPath = code ? `/play/${code}` : "";
  const shareUrl =
    joinPath && typeof window !== "undefined"
      ? new URL(joinPath, window.location.origin).href
      : "";

  return (
    <main className="shell presenter-shell">
      <Brand />
      <section className="lobby">
        <h2>Presenter controls</h2>
        {authorized && (
          <p className="presenter-instructions">
            Set up the event here and open its stadium board for the audience.
          </p>
        )}
        {!authorized ? (
          <form
            key="presenter-login"
            className="configuration"
            onSubmit={(event) => {
              event.preventDefault();
              void operate(async () => {
                await requestData("/api/presenter", post({}, token));
                setToken("");
                setAuthorized(true);
                try {
                  setCode(localStorage.getItem(activeKey) ?? "");
                } catch {}
              });
            }}
          >
            <label>
              Operator token
              <input
                type="password"
                autoComplete="off"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                required
              />
            </label>
            <div className="join-fields">
              <button disabled={pending}>Unlock presenter</button>
            </div>
          </form>
        ) : (
          <form
            key="event-configuration"
            className="configuration"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void operate(async () => {
                const created = await requestData<CreatedSession>(
                  "/api/sessions",
                  operatorPost(Object.fromEntries(form)),
                );
                try {
                  localStorage.setItem(activeKey, created.code);
                } catch {}
                setCopied(false);
                setRestoreError("");
                setCode(created.code);
              });
            }}
          >
            <label>
              Event title
              <input
                name="eventTitle"
                defaultValue="Maryland Halftime"
                required
                maxLength={80}
              />
            </label>
            <label>
              Opponent
              <input
                name="opponent"
                defaultValue={demonstration.opponent}
                required
                maxLength={48}
              />
            </label>
            <label>
              Venue
              <input
                name="venue"
                defaultValue={demonstration.venue}
                required
                maxLength={48}
              />
            </label>
            <label>
              Tipoff (include timezone)
              <input
                name="tipoffAt"
                defaultValue={demonstration.tipoffAt}
                required
              />
            </label>
            <label>
              Example reward
              <input
                name="reward"
                defaultValue={demonstration.reward}
                required
                maxLength={80}
              />
            </label>
            <label>
              Timing profile
              <select name="mode" defaultValue={demonstration.mode}>
                <option value="accelerated">
                  Quick Rally · two games · about 1 min
                </option>
                <option value="showcase">
                  Showcase Rally · three games · 1 min 46 sec
                </option>
                <option value="standard">
                  Full Halftime Rally · three games · about 4 min
                </option>
              </select>
            </label>
            <div className="join-fields">
              <button disabled={pending}>Create new event</button>
            </div>
          </form>
        )}
        {(error || restoreError) && (
          <p role="alert" className="notice">
            {error || restoreError}
          </p>
        )}
      </section>
      {authorized && code && (
        <section className="lobby">
          <div className="lobby-heading">
            <h2>Session {code}</h2>
            <div className="presenter-badges">
              {active && (
                <span className={`status-pill status-${active.session.status}`}>
                  {active.session.status === "completed"
                    ? "FINAL"
                    : active.session.status === "live"
                      ? "LIVE"
                      : "LOBBY"}
                </span>
              )}
              {active && (
                <span className="count">{active.participantCount} joined</span>
              )}
            </div>
          </div>
          <p>
            <Link href={joinPath}>Player lobby</Link> ·{" "}
            <Link href={`/board/${code}`} target="_blank">
              Open presentation board
            </Link>
          </p>
          <div className="join-fields">
            <input
              aria-label="Invitation link"
              ref={invite}
              readOnly
              value={shareUrl}
              onFocus={(event) => event.target.select()}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                try {
                  if (navigator.clipboard)
                    await navigator.clipboard.writeText(shareUrl);
                  else {
                    invite.current?.select();
                    if (!document.execCommand("copy")) return;
                  }
                  setCopied(true);
                } catch {
                  invite.current?.select();
                }
              }}
            >
              {copied ? "Copied" : "Copy invite"}
            </button>
          </div>
          <div className="join-fields">
            <button
              disabled={pending || !active || Boolean(started)}
              onClick={() =>
                void operate(async () => {
                  setState(
                    await requestData<SessionState>(
                      `/api/sessions/${code}/start`,
                      operatorPost({}),
                    ),
                  );
                })
              }
            >
              Start halftime
            </button>
          </div>
          {active?.stage === "bucketBlitz" && (
            <p className="notice">
              Bucket Blitz is live · {active.bucket?.completedAttempts} shots
              taken
            </p>
          )}
          {active?.format === "arcade" && active.stage !== "results" && (
            <div className="join-fields">
              <button
                type="button"
                className="btn-danger"
                disabled={pending}
                onClick={() => {
                  if (!window.confirm("End this session for every player?"))
                    return;
                  void operate(async () => {
                    await requestData(`/api/sessions/${code}`, {
                      method: "DELETE",
                      headers,
                    });
                    localStorage.removeItem(activeKey);
                    setState(undefined);
                    setCode("");
                  });
                }}
              >
                Cancel session
              </button>
            </div>
          )}
          {active?.format === "arcade" && active.takes?.moderation && (
            <details className="notice" open>
              <summary>
                Terp Takes moderation · {active.takes.moderation.rejected}{" "}
                rejected
              </summary>
              <ul className="results takes-moderation">
                {active.takes.moderation.entries.map((entry) => (
                  <li key={entry.id}>
                    <span>{entry.text}</span>
                    <button
                      type="button"
                      className="takes-control"
                      disabled={
                        pending || entry.hidden || active.stage === "takesOutro"
                      }
                      onClick={() =>
                        void operate(async () => {
                          await requestData(
                            `/api/sessions/${code}/hide`,
                            operatorPost({ id: entry.id }),
                          );
                        })
                      }
                    >
                      {entry.hidden ? "Hidden" : "Hide take"}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {active?.format === "arcade" && active.stage === "transition" && (
            <p className="notice">
              {active.nextGame === "terpTakes" ? "Terp Takes" : "Clutch Time"}{" "}
              starts next.
            </p>
          )}
          {active?.stage === "clutchTime" && (
            <p className="notice">
              Clutch Time is live · {active.clutch?.completed ?? 0} plays
              submitted
            </p>
          )}
          {started && active?.stage === "lobby" && (
            <p className="notice" role="status">
              Halftime scheduled.
            </p>
          )}
          {active?.format === "arcade" && active.championship?.winner && (
            <section className="notice">
              <strong>Winner · {active.championship.winner}</strong>
              <p>{active.session.event.reward}</p>
              <code>{active.championship.rewardReference}</code>
              <div className="join-fields">
                <button
                  type="button"
                  disabled={
                    pending || Boolean(active.championship.distributedAt)
                  }
                  onClick={() => {
                    if (
                      window.confirm(
                        "Mark this reward distributed after verifying the winning browser?",
                      )
                    ) {
                      void operate(async () => {
                        await requestData(
                          `/api/sessions/${code}/distribute`,
                          operatorPost({}),
                        );
                      });
                    }
                  }}
                >
                  {active.championship.distributedAt
                    ? "Distributed"
                    : "Mark distributed"}
                </button>
              </div>
            </section>
          )}
          {active?.format === "arcade" && active.results && (
            <div className="notice">
              <div
                className="sponsor-recap"
                aria-label="Rally engagement recap"
              >
                <p className="show-kicker">RALLY ENGAGEMENT RECAP</p>
                <div className="sponsor-metrics">
                  <div>
                    <strong>{active.participantCount}</strong>
                    <span>Terps joined</span>
                  </div>
                  <div>
                    <strong>{active.bucket?.completedAttempts ?? 0}</strong>
                    <span>Shots taken</span>
                  </div>
                  <div>
                    <strong>
                      {active.participantCount > 0
                        ? `${Math.round((active.results.filter((r) => r.completedAttempts > 0 || (r.clutch?.attemptedSequences ?? 0) > 0).length / active.participantCount) * 100)}%`
                        : "0%"}
                    </strong>
                    <span>Active completion</span>
                  </div>
                  <div>
                    <strong>
                      {active.championship?.distributedAt
                        ? "Claimed"
                        : active.championship?.winner
                          ? "Ready"
                          : "—"}
                    </strong>
                    <span>Reward status</span>
                  </div>
                </div>
              </div>
              <h3>
                {active.clutchTotalPositions
                  ? active.fullRally
                    ? "Three-game results"
                    : "Two-game results"
                  : "Bucket Blitz results"}
              </h3>
              {active.results.length === 0 ? (
                <p>No participants joined.</p>
              ) : (
                <ul className="results bucket-results">
                  {active.results.map((row, index) => (
                    <li key={index}>
                      <strong>{row.displayName}</strong>
                      <span>
                        {row.baskets}
                        {active.bucket?.totalAttempts != null &&
                          `/${active.bucket.totalAttempts}`}{" "}
                        {row.baskets === 1 &&
                        active.bucket?.totalAttempts == null
                          ? "basket"
                          : "baskets"}
                        {row.clutch && (
                          <span className="result-clutch">
                            {row.clutch.correctPositions}/
                            {active.clutchTotalPositions} remembered
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
