"use client";

import { useState } from "react";
import type { ArcadeSessionState } from "@/competition/contracts";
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
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [voted, setVoted] = useState<string>();
  const [selection, setSelection] = useState<{ id: string; side: string }>();
  const [error, setError] = useState("");
  const matchup = takes.matchup;
  const submit = async (action: "take" | "vote", body: object) => {
    setBusy(true);
    setError("");
    try {
      await requestData(`${path}/${action}`, {
        ...post(body),
        timeoutMs: 4500,
      });
      if (action === "take") setSaved(true);
      else setVoted(matchup?.id);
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
          <p className="show-kicker">CROWD JUDGING</p>
          <h2>Which take wins?</h2>
          {board ? (
            <div className="takes-meter">
              <p className="takes-board-prompt">{takes.prompt}</p>
              <strong>
                {takes.votes} / {takes.assigned} votes
              </strong>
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
              {(["left", "right"] as const).map((side, index) => (
                <button
                  key={side}
                  type="button"
                  aria-pressed={
                    selection?.id === matchup.id && selection.side === side
                  }
                  disabled={busy || voted === matchup.id}
                  onClick={() => {
                    setSelection({ id: matchup.id, side });
                    void submit("vote", { id: matchup.id, side });
                  }}
                >
                  <span>{index ? "TAKE B" : "TAKE A"}</span>
                  {matchup[side]}
                </button>
              ))}
            </div>
          ) : (
            <p>
              {joined
                ? "No more matchups right now."
                : "Voting is open to registered players."}
            </p>
          )}
        </>
      ) : stage === "takesOutro" ? (
        <>
          <p className="show-kicker">VOTING CLOSED</p>
          <h2>Takes are locked</h2>
          <p>
            {nextGame === "clutchTime"
              ? "Clutch Time is next."
              : "The championship reveal is next."}
          </p>
        </>
      ) : (
        <>
          <p className="show-kicker">THE PROMPT</p>
          <h2>{takes.prompt}</h2>
          {board ? (
            <p className="takes-meter">
              <strong>{takes.responses}</strong> responses in
            </p>
          ) : stage === "takesIntro" ? (
            <p>Write a short take, then vote for your favorites.</p>
          ) : saved || takes.submitted ? (
            <p role="status" className="takes-confirmed">
              Take locked. Voting opens when the clock ends.
            </p>
          ) : joined ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy) void submit("take", { text: draft });
              }}
            >
              <label htmlFor="take-text">Your take</label>
              <textarea
                id="take-text"
                rows={3}
                value={draft}
                onChange={(event) =>
                  setDraft([...event.target.value].slice(0, 120).join(""))
                }
              />
              <div className="takes-actions">
                <span>{[...draft].length}/120</span>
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
      {voted && stage === "takesVote" && !error && (
        <p className="takes-confirmed" role="status">
          Vote locked.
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
