"use client";

import Link from "next/link";
import { useState } from "react";
import type { CreatedSession, SessionState } from "@/competition/contracts";
import { demonstration } from "@/competition/defaults";
import { Brand } from "../brand";
import { post, requestData } from "../session-client";

export default function Presenter() {
  const [token, setToken] = useState("");
  const [created, setCreated] = useState<CreatedSession>();
  const [started, setStarted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function operate(action: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Presenter action failed.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="shell">
      <Brand />
      <section className="lobby">
        <h2>Presenter controls</h2>
        <p className="rules">
          Each new session has its own join code and results.
        </p>
        <form
          className="configuration"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void operate(async () => {
              setCreated(
                await requestData<CreatedSession>(
                  "/api/sessions",
                  post(Object.fromEntries(form), token),
                ),
              );
              setStarted(false);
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
              <option value="accelerated">Accelerated · 20 seconds</option>
              <option value="standard">Standard · 45 seconds</option>
            </select>
          </label>
          <div className="join-fields">
            <button disabled={pending}>Create demo session</button>
          </div>
        </form>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
      </section>
      {created && (
        <section className="lobby">
          <h2>Session {created.code}</h2>
          <p>
            <Link href={created.joinPath}>Player lobby</Link> ·{" "}
            <Link href={created.boardPath} target="_blank">
              Open presentation board
            </Link>
          </p>
          <div className="join-fields">
            <button
              disabled={pending || started}
              onClick={() =>
                void operate(async () => {
                  await requestData<SessionState>(
                    `/api/sessions/${created.code}/start`,
                    post({}, token),
                  );
                  setStarted(true);
                })
              }
            >
              Start halftime
            </button>
          </div>
          {started && (
            <p className="notice" role="status">
              Halftime scheduled. The board follows the shared countdown.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
