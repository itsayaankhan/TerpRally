"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  positions,
  isMemoryInput,
  visibleClutchCue,
  type PositionId,
} from "@/competition/clutch-time";
import type { ClutchState } from "@/competition/contracts";
import { playSpotTone, playVoteLock } from "./arcade-audio";

const byId = new Map(positions.map((position) => [position.id, position]));
const indexById = new Map(
  positions.map((position, index) => [position.id, index]),
);

export function ClutchCourt({
  play,
  now,
  board,
  submit,
  draftKey,
}: {
  play: ClutchState;
  now: number;
  board: boolean;
  draftKey?: string;
  submit?: (ordinal: number, positions: PositionId[]) => Promise<boolean>;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<PositionId[]>(() => {
    if (!draftKey || typeof window === "undefined") return [];
    try {
      const saved: unknown = JSON.parse(
        sessionStorage.getItem(draftKey) ?? "null",
      );
      return isMemoryInput(saved, play.length) ? saved : [];
    } catch {
      return [];
    }
  });
  const input = useRef(chosen);
  function remember(sequence: PositionId[]) {
    input.current = sequence;
    setChosen(sequence);
    if (draftKey)
      try {
        sessionStorage.setItem(draftKey, JSON.stringify(sequence));
      } catch {}
  }
  const [saving, setSaving] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const inFlight = useRef(false);
  const cue = visibleClutchCue(
    play.part,
    play.shownSequence,
    now - Date.parse(play.cueAt),
    play.cueMs,
  );
  const active = cue?.active;
  const prior = cue?.prior;
  const lastCuePlayed = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (board || !active || cue?.index === undefined) return;
    if (lastCuePlayed.current === cue.index) return;
    lastCuePlayed.current = cue.index;
    const spotIdx = indexById.get(active);
    if (spotIdx !== undefined) playSpotTone(spotIdx);
  }, [active, board, cue?.index]);
  const from = active
    ? prior
      ? byId.get(prior)
      : { x: 50, y: 92 }
    : chosen.length > 1
      ? byId.get(chosen.at(-2)!)
      : undefined;
  const to = active
    ? byId.get(active)
    : chosen.length
      ? byId.get(chosen.at(-1)!)
      : undefined;
  const locked = accepted || play.locked;
  const canPlay =
    Boolean(submit) &&
    play.part === "reproduce" &&
    !locked &&
    now < Date.parse(play.endsAt) - 150;

  async function lock(sequence: PositionId[]) {
    if (
      !submit ||
      !canPlay ||
      inFlight.current ||
      sequence.length === 0 ||
      now >= Date.parse(play.endsAt) - 150
    )
      return;
    inFlight.current = true;
    setSaving(true);
    try {
      if (await submit(play.ordinal, sequence)) {
        setAccepted(true);
        playVoteLock();
        if (draftKey)
          try {
            sessionStorage.removeItem(draftKey);
          } catch {}
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const caption = locked
    ? play.ordinal + 1 < play.count
      ? `Play locked · Next play in ${Math.max(1, Math.ceil((Date.parse(play.endsAt) - now) / 1000))}s`
      : "Play locked · Final whistle ahead"
    : play.part === "prepare"
      ? "Get ready"
      : play.part === "watch"
        ? board
          ? "Players are watching the play"
          : "Watch the passes"
        : play.part === "ready"
          ? "Your turn is next"
          : board
            ? "Players are recreating the play"
            : submit
              ? "Tap the spots in order"
              : "Registration has closed.";

  return (
    <section className={board ? "clutch-layout clutch-board" : "clutch-layout"}>
      <div className="clutch-play">
        <div className="arcade-hud">
          <strong>
            Play {play.ordinal + 1} of {play.count}
          </strong>
          {board ? (
            <span>{play.completed} submitted</span>
          ) : (
            <span>
              {play.part === "watch"
                ? `${play.length} passes`
                : `${play.submittedCount ?? chosen.length}/${play.length} spots`}
            </span>
          )}
        </div>
        <div className="clutch-court">
          <svg viewBox="0 0 400 400" aria-hidden="true">
            <defs>
              <linearGradient id={`${id}-map`} x2="0" y2="1">
                <stop stopColor="#8e6334" />
                <stop offset="0.65" stopColor="#b9864c" />
                <stop offset="1" stopColor="#cfa065" />
              </linearGradient>
              <pattern
                id={`${id}-planks`}
                width="23"
                height="400"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M0 0v400M0 89h23m-23 166h23"
                  stroke="#5b391a"
                  strokeOpacity=".22"
                />
              </pattern>
            </defs>
            <rect width="400" height="400" fill="#09090b" />
            <rect
              x="13"
              y="15"
              width="374"
              height="370"
              rx="7"
              fill={`url(#${id}-map)`}
              stroke="#ffffff"
              strokeWidth="2.5"
            />
            <rect
              x="13"
              y="15"
              width="374"
              height="370"
              fill={`url(#${id}-planks)`}
            />
            <path
              d="M144 15h112v177H144Z"
              fill="#ce1126"
              fillOpacity=".9"
              stroke="#ffffff"
              strokeWidth="2.4"
            />
            <path
              d="M144 192a56 55 0 0 0 112 0 M144 192a56 55 0 0 1 112 0 M47 15v66a153 153 0 0 0 306 0V15 M147 385a53 53 0 0 1 106 0"
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.4"
            />
            <path d="M172 42h56" stroke="#ffffff" strokeWidth="4.5" />
            <circle
              cx="200"
              cy="56"
              r="9"
              stroke="#ffd520"
              strokeWidth="3.5"
              fill="none"
            />
            <text
              x="200"
              y="381"
              fill="#ffffff"
              fillOpacity=".42"
              textAnchor="middle"
              fontSize="10"
              letterSpacing="3.5"
              fontWeight="900"
            >
              XFINITY PLAYBOOK
            </text>
            {from && to && (
              <circle
                className="play-flight"
                key={active ? cue?.index : chosen.length}
                r="8"
                fill="#ffd520"
                stroke="#000000"
                strokeWidth="2"
              >
                <animateMotion
                  dur="0.26s"
                  fill="freeze"
                  path={`M${from.x * 4} ${from.y * 4} L${to.x * 4} ${to.y * 4}`}
                />
              </circle>
            )}
            {from && to && (
              <line
                x1={from.x * 4}
                y1={from.y * 4}
                x2={to.x * 4}
                y2={to.y * 4}
                stroke="#ffd520"
                strokeWidth="4.5"
                strokeDasharray="6 7"
                opacity=".95"
              />
            )}
            {board && play.completed > 0 && (
              <circle
                key={play.completed}
                className="clutch-board-pulse"
                cx="200"
                cy="230"
                r="45"
                fill="none"
                stroke="#ffcc75"
                strokeWidth="5"
              />
            )}
          </svg>
          {positions.map((position) => {
            const selection = chosen.lastIndexOf(position.id);
            return (
              <button
                type="button"
                key={position.id}
                aria-label={position.label}
                data-cue-index={active === position.id ? cue?.index : undefined}
                disabled={!canPlay || saving || chosen.length >= play.length}
                className={`court-spot${active === position.id ? " lit" : ""}${selection >= 0 ? " selected" : ""}`}
                style={{ left: `${position.x}%`, top: `${position.y}%` }}
                onClick={() => {
                  if (
                    !canPlay ||
                    inFlight.current ||
                    input.current.length >= play.length
                  )
                    return;
                  const sequence = [...input.current, position.id];
                  const spotIdx = indexById.get(position.id);
                  if (spotIdx !== undefined) playSpotTone(spotIdx);
                  remember(sequence);
                  if (sequence.length === play.length) void lock(sequence);
                }}
              >
                {active === position.id ? (
                  <span className="pass-ball" />
                ) : selection >= 0 ? (
                  selection + 1
                ) : (
                  <span className="spot-center" />
                )}
              </button>
            );
          })}
        </div>
        {!board && (
          <div className="clutch-controls">
            <span className="clutch-progress" aria-hidden="true">
              {Array.from({ length: play.length }, (_, idx) => {
                const filled =
                  play.part === "watch"
                    ? cue?.index !== undefined && idx <= cue.index
                    : idx < (play.submittedCount ?? chosen.length);
                return (
                  <i key={idx} className={filled ? "filled" : undefined} />
                );
              })}
            </span>
            <p role="status">
              {!saving && (
                <strong className="clutch-phase">
                  {locked
                    ? "SAVED"
                    : play.part === "reproduce"
                      ? "EXECUTE"
                      : play.part === "watch"
                        ? "WATCH"
                        : "GET READY"}
                </strong>
              )}
              {saving ? "Saving play…" : caption}
            </p>
            {canPlay && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    remember(input.current.slice(0, -1));
                  }}
                  disabled={saving || chosen.length === 0}
                >
                  Undo
                </button>
                {chosen.length > 0 && !saving && (
                  <button
                    type="button"
                    onClick={() => void lock(input.current)}
                  >
                    {chosen.length === play.length
                      ? "Retry play"
                      : `Bank ${chosen.length} ${chosen.length === 1 ? "pass" : "passes"}`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {board && (
        <aside className="clutch-board-copy">
          <strong>{caption}</strong>
          <p>
            <b>{play.completed}</b> plays submitted
          </p>
        </aside>
      )}
    </section>
  );
}
