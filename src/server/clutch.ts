import "server-only";
import {
  clutchPhase,
  clutchWindow,
  correctPrefix,
  isMemoryInput,
  isClutchRound,
  type ClutchRound,
} from "@/competition/clutch-time";
import type { ClutchState } from "@/competition/contracts";
import type { GamePlan } from "@/competition/game-plan";
import { database } from "./db";
import { digest } from "./presenter";

export function clutchPlan(plan: GamePlan, startsAt: number) {
  let start = startsAt;
  for (const round of plan) {
    if (round.game === "clutchTime")
      return isClutchRound(round) ? { round, start } : null;
    start += round.seconds * 1000;
  }
  return null;
}

export async function clutchSnapshot(
  sessionId: string,
  round: ClutchRound,
  start: number,
  now: number,
  token?: string,
): Promise<ClutchState | null> {
  const phase = clutchPhase(round, start, now);
  if (!phase) return null;
  const db = await database();
  const [activity] = await db.query<{
    completed: number;
    joined: boolean;
    submitted: number | null;
  }>(
    `select (select count(*)::int from rally.clutch_submissions where session_id = $1) as completed,
      exists(select 1 from rally.session_participants where session_id = $1 and identity_hash = $2) as joined,
      (select jsonb_array_length(c.positions) from rally.clutch_submissions c
        join rally.session_participants p on p.id = c.participant_id
        where c.session_id = $1 and c.ordinal = $3 and p.identity_hash = $2) as submitted`,
    [sessionId, token ? digest(token) : "", phase.ordinal],
  );
  const sequence = round.sequences[phase.ordinal];
  return {
    ordinal: phase.ordinal,
    count: round.sequences.length,
    length: sequence.length,
    part: phase.part,
    cueAt: new Date(phase.cueAt).toISOString(),
    cueMs: round.cueMs,
    endsAt: new Date(phase.endsAt).toISOString(),
    completed: activity.completed,
    locked: activity.submitted !== null,
    ...(activity.submitted === null
      ? {}
      : { submittedCount: activity.submitted }),
    shownSequence:
      (phase.part === "prepare" || phase.part === "watch") && activity.joined
        ? sequence
        : null,
  };
}

export async function saveClutchPlay(
  code: string,
  token: string,
  ordinal: number,
  values: unknown,
) {
  const db = await database();
  const [session] = await db.query<{
    id: string;
    starts_at: Date | null;
    game_plan: GamePlan | null;
  }>(
    "select id, starts_at, game_plan from rally.sessions where join_code = $1",
    [code],
  );
  if (!session?.game_plan) return "missing";
  if (!session.starts_at) return "closed";
  const clutch = clutchPlan(session.game_plan, session.starts_at.getTime());
  if (!clutch) return "missing";
  const expected = clutch.round.sequences[ordinal];
  const window = clutchWindow(clutch.round, clutch.start, ordinal);
  if (!window || !expected || !isMemoryInput(values, expected.length))
    return "invalid";
  const [saved] = await db.query<{ outcome: string }>(
    "select rally.save_clutch_play($1, $2, $3, $4::text::jsonb, $5, $6, $7, $8) as outcome",
    [
      session.id,
      digest(token),
      ordinal,
      JSON.stringify(values),
      correctPrefix(expected, values),
      new Date(window.reproduceAt).toISOString(),
      new Date(window.endsAt).toISOString(),
      expected.length,
    ],
  );
  return saved.outcome;
}
