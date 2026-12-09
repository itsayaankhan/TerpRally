"use client";

import { useState } from "react";
import type { ArcadeSessionState } from "@/competition/contracts";
import { playVoteLock } from "./arcade-audio";
import { post, requestData } from "./session-client";

type State = NonNullable<ArcadeSessionState["takes"]>;

export function TerpTakes({
  takes,
  stage,
  path,
  board,
  joined,
  nextGame,
}: {
  takes: State;
  stage: ArcadeSessionState["stage"];
  path: string;
  board: boolean;
  joined: boolean;
  nextGame?: ArcadeSessionState["nextGame"];
}) {
  const [draft, setDraft] = useState("");
  const [lockedText, setLockedText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [voted, setVoted] = useState<string>();
  const [selection, setSelection] = useState<{ id: string; side: string }>();
  const [error, setError] = useState("");
  const matchup = takes.matchup;
  const charCount = [...draft].length;
  const votePct =
    takes.assigned > 0
      ? Math.min(100, Math.round((takes.votes / takes.assigned) * 100))
      : 0;

  const submit = async (action: "take" | "vote", body: object) => {
    setBusy(true);
    setError("");
    try {
      await requestData(`${path}/${action}`, {
        ...post(body),
        timeoutMs: 30000,
      });
      playVoteLock();
      if (action === "take") {
        setSaved(true);
        setLockedText(draft.trim());
      } else {
        setVoted(matchup?.id);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="takes-stage" data-takes-phase={stage}>
      <div className="show-stripe" aria-hidden="true" />
      {stage === "takesVote" ? (
        <>
          <p className="show-kicker">CROWD JUDGING · ANONYMOUS MATCHUP</p>
          <h2>Which take wins?</h2>
          {board ? (
            <div className="takes-meter">
              <p className="takes-board-prompt">{takes.prompt}</p>
              <div className="takes-meter-row">
                <strong>
                  {takes.votes} / {takes.assigned} votes
                </strong>
                <span className="takes-meter-pct">{votePct}%</span>
              </div>
              <progress
                aria-label="Votes submitted"
                max={Math.max(takes.assigned, 1)}
                value={takes.votes}
              />
            </div>
          ) : matchup ? (
            <div className="takes-match" key={matchup.id}>
              <span className="takes-versus" aria-hidden="true">
                VS
              </span>
              {(["left", "right"] as const).map((side, index) => {
                const isPicked =
                  selection?.id === matchup.id && selection.side === side;
                return (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={isPicked}
                    disabled={busy || voted === matchup.id}
                    onClick={() => {
                      setSelection({ id: matchup.id, side });
                      void submit("vote", { id: matchup.id, side });
                    }}
                  >
                    <span className="takes-card-header">
                      <span>{index ? "TAKE B" : "TAKE A"}</span>
                      {isPicked && voted === matchup.id && (
                        <span className="takes-picked-tag">LOCKED IN</span>
                      )}
                    </span>
                    <span className="takes-card-body">{matchup[side]}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="takes-waiting">
              {!joined
                ? "Voting is open to registered players."
                : takes.assigned === 0
                  ? "At least 3 players must submit takes for anonymous head-to-head voting. Scoring will use Bucket Blitz and Clutch Time."
                  : "All matchups voted — waiting for the crowd clock."}
            </p>
          )}
        </>
      ) : stage === "takesOutro" ? (
        <>
          <p className="show-kicker">VOTING CLOSED · THE WALL HAS SPOKEN</p>
          <h2>Takes are locked</h2>
          <p>
            {nextGame === "clutchTime"
              ? "Clutch Time is up next on the hardwood."
              : "The Maryland championship reveal is up next."}
          </p>
        </>
      ) : (
        <>
          <p className="show-kicker">THE PROMPT · TERP TAKES</p>
          <h2>{takes.prompt}</h2>
          {board ? (
            <div className="takes-meter">
              <p className="takes-board-count">
                <strong>{takes.responses}</strong>{" "}
                {takes.responses === 1 ? "take locked in" : "takes locked in"}
              </p>
            </div>
          ) : stage === "takesIntro" ? (
            <p className="takes-waiting">
              Write your funniest short take, then judge anonymous head-to-head
              matchups.
            </p>
          ) : saved || takes.submitted ? (
            <div role="status" className="takes-receipt">
              <span className="takes-receipt-kicker">TAKE LOCKED IN</span>
              {lockedText && (
                <p className="takes-receipt-quote">
                  &ldquo;{lockedText}&rdquo;
                </p>
              )}
              <p className="takes-confirmed">
                Voting opens automatically when the clock ends.
              </p>
            </div>
          ) : joined ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy) void submit("take", { text: draft });
              }}
            >
              <label htmlFor="take-text" className="field-label">
                Your take for The Wall
              </label>
              <textarea
                id="take-text"
                rows={3}
                placeholder="Drop your funniest Maryland take..."
                value={draft}
                onChange={(event) =>
                  setDraft([...event.target.value].slice(0, 120).join(""))
                }
              />
              <div className="takes-char-bar" aria-hidden="true">
                <i
                  style={{
                    width: `${Math.min(100, (charCount / 120) * 100)}%`,
                  }}
                  data-near={charCount >= 100 ? "true" : undefined}
                />
              </div>
              <div className="takes-actions">
                <span className="takes-counter">{charCount}/120</span>
                <button disabled={busy || !draft.trim()}>
                  {busy ? "Saving…" : "Lock take"}
                </button>
              </div>
            </form>
          ) : (
            <p>Registration has closed.</p>
          )}
        </>
      )}
      {voted &&
        matchup &&
        voted === matchup.id &&
        stage === "takesVote" &&
        !error && (
          <p className="takes-confirmed" role="status">
            Vote locked. Next matchup incoming…
          </p>
        )}
      {error && (
        <p role="alert" className="arcade-error">
          {error}
        </p>
      )}
    </section>
  );
}
