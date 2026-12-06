import "server-only";
import { evaluateShot } from "@/competition/bucket-blitz";
import type {
  ArcadeSessionState,
  Mode,
  ShotRequest,
} from "@/competition/contracts";
import { bucketHoop, type GamePlan } from "@/competition/game-plan";
import { gamePhase } from "@/competition/timeline";
import { clutchPlan, clutchSnapshot } from "./clutch";
import { database } from "./db";
import { digest } from "./presenter";

export interface SessionRow {
  id: string;
  opponent: string;
  tipoff_at: Date;
  venue: string;
  reward_title: string;
  reward_note: string;
  mode: Mode;
  starts_at: Date | null;
  finalized_at: Date | null;
  server_now: Date;
  trivia_seconds: number;
  event_title: string | null;
  game_plan: GamePlan | null;
}

function attemptId(sessionId: string, token: string, ordinal: number) {
  return digest(`bucket:${sessionId}:${token}:${ordinal}`);
}

export async function bucketSnapshot(
  code: string,
  session: SessionRow,
  plan: GamePlan,
  token?: string,
): Promise<ArcadeSessionState> {
  const db = await database();
  const phase = gamePhase(
    session.starts_at?.getTime() ?? null,
    session.server_now.getTime(),
    plan,
  );
  const memory = clutchPlan(plan, session.starts_at?.getTime() ?? 0);
  const clutch =
    memory && phase.stage === "clutchTime"
      ? await clutchSnapshot(
          session.id,
          memory.round,
          memory.start,
          session.server_now.getTime(),
          token,
        )
      : null;
  const clutchTotalPositions =
    memory?.round.sequences.reduce(
      (total, sequence) => total + sequence.length,
      0,
    ) ?? null;
  const finished = phase.stage === "results";
  if (finished && !session.finalized_at) {
    const [result] = await db.query<{ ok: boolean }>(
      "select rally.finalize_bucket($1) as ok",
      [session.id],
    );
    if (!result.ok)
      throw new Error("Bucket Blitz finalization did not complete.");
  }

  const [activity] = await db.query<{
    participants: number;
    attempts: number;
    baskets: number;
  }>(
    `select (select count(*)::int from rally.session_participants where session_id = $1) as participants,
       count(*)::int as attempts, (count(*) filter (where made))::int as baskets
       from rally.bucket_shots where session_id = $1`,
    [session.id],
  );
  const [player] = token
    ? await db.query<{
        name: string;
        attempts: number;
        baskets: number;
        ordinal: number | null;
        made: boolean | null;
        precision: number | null;
      }>(
        `select p.display_name as name, aggregate.attempts, aggregate.baskets,
       last.ordinal, last.made, last.precision
       from rally.session_participants p
       cross join lateral (
         select count(*)::int as attempts, (count(*) filter (where made))::int as baskets
         from rally.bucket_shots where participant_id = p.id
       ) aggregate
       left join lateral (
         select ordinal, made, precision from rally.bucket_shots
         where participant_id = p.id order by ordinal desc limit 1
       ) last on true
       where p.session_id = $1 and p.identity_hash = $2`,
        [session.id, digest(token)],
      )
    : [];
  const round = plan[0];
  const hoop =
    phase.stage === "bucketBlitz" && player
      ? bucketHoop(round, player.attempts)
      : undefined;
  const results = finished
    ? await db.query<{
        displayName: string;
        baskets: number;
        completedAttempts: number;
        precisionTotal: number;
        yours: boolean;
        correctPositions: number;
        perfectSequences: number;
        attemptedSequences: number;
      }>(
        `select p.display_name as "displayName", score.points as baskets,
       count(s.ordinal)::int as "completedAttempts", coalesce(sum(s.precision), 0)::int as "precisionTotal",
       p.identity_hash = $2 as yours,
       memory.correct as "correctPositions", memory.perfect as "perfectSequences",
       memory.attempted as "attemptedSequences"
       from rally.scores score
       join rally.session_participants p on p.id = score.participant_id
       left join rally.bucket_shots s on s.participant_id = p.id
       cross join lateral (
         select coalesce(sum(c.correct_prefix), 0)::int as correct,
           (count(*) filter (where c.correct_prefix = jsonb_array_length(c.positions)))::int as perfect,
           count(*)::int as attempted
         from rally.clutch_submissions c where c.participant_id = p.id
       ) memory
       where score.session_id = $1
       group by p.id, score.points, memory.correct, memory.perfect, memory.attempted
       order by case when $3::boolean then 0 else score.points end desc, p.display_name, p.id`,
        [
          session.id,
          token ? digest(token) : "",
          Boolean(memory && round.scoring !== "timed"),
        ],
      )
    : null;
  return {
    format: "arcade",
    session: {
      id: session.id,
      code,
      title: session.event_title ?? "Maryland Halftime",
      status: finished
        ? "completed"
        : phase.stage === "lobby"
          ? "lobby"
          : "live",
      event: {
        opponent: session.opponent,
        tipoffAt: session.tipoff_at.toISOString(),
        venue: session.venue,
        reward: session.reward_title,
        rewardNote: session.reward_note,
        simulated: true,
        mode: session.mode,
      },
    },
    ...phase,
    serverNow: session.server_now.toISOString(),
    participantCount: activity.participants,
    participant:
      player && token
        ? {
            displayName: player.name,
            completedAttempts: player.attempts,
            baskets: player.baskets,
            attempt: hoop
              ? {
                  id: attemptId(session.id, token, player.attempts),
                  ordinal: player.attempts,
                  hoop,
                }
              : null,
            lastShot:
              player.ordinal === null ||
              player.made === null ||
              player.precision === null
                ? null
                : {
                    id: attemptId(session.id, token, player.ordinal),
                    ordinal: player.ordinal,
                    made: player.made,
                    precision: player.precision,
                  },
          }
        : null,
    bucket:
      phase.stage === "lobby"
        ? null
        : {
            totalAttempts:
              round.scoring === "timed" ? null : round.attempts.length,
            completedAttempts: activity.attempts,
            baskets: activity.baskets,
          },
    clutch,
    clutchTotalPositions,
    results:
      results?.map(
        ({
          correctPositions,
          perfectSequences,
          attemptedSequences,
          ...result
        }) => ({
          ...result,
          clutch: memory
            ? { correctPositions, perfectSequences, attemptedSequences }
            : null,
        }),
      ) ?? null,
  };
}

export async function saveBucketShot(
  code: string,
  token: string,
  shot: ShotRequest,
) {
  const db = await database();
  const [session] = await db.query<{
    id: string;
    game_plan: GamePlan | null;
    joined: boolean;
  }>(
    `select s.id, s.game_plan, exists (
       select 1 from rally.session_participants p where p.session_id = s.id and p.identity_hash = $2
     ) as joined from rally.sessions s where s.join_code = $1`,
    [code, digest(token)],
  );
  if (!session?.game_plan) return "missing";
  if (!session.joined) return "not_joined";
  const round = session.game_plan[0];
  const ordinal =
    shot.ordinal ??
    (round.scoring === "timed"
      ? -1
      : round.attempts.findIndex(
          (_, index) => attemptId(session.id, token, index) === shot.attemptId,
        ));
  if (ordinal < 0 || attemptId(session.id, token, ordinal) !== shot.attemptId)
    return "invalid";
  const hoop = bucketHoop(round, ordinal);
  if (!hoop) return "invalid";

  const { made, precision } = evaluateShot(shot, hoop);
  const [result] = await db.query<{ outcome: string }>(
    "select rally.save_bucket_shot($1, $2, $3, $4, $5, $6, $7, $8) as outcome",
    [
      code,
      digest(token),
      ordinal,
      shot.directionX,
      shot.directionY,
      shot.power,
      made,
      precision,
    ],
  );
  return result.outcome;
}
