import "server-only";
import { evaluateShot } from "@/competition/bucket-blitz";
import type {
  ArcadeSessionState,
  ContinuousShotRequest,
  ContinuousShotReceipt,
  Mode,
  ShotRequest,
} from "@/competition/contracts";
import { bucketHoop, shotSlot, type GamePlan } from "@/competition/game-plan";
import { gamePhase } from "@/competition/timeline";
import { clutchPlan, clutchSnapshot } from "./clutch";
import { takesPlan, takesSnapshot } from "./takes";
import { safeDisplayName } from "./moderation";
import { database } from "./db";
import { digest } from "./presenter";
import { SessionStateError } from "./session-errors";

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
  takes_assigned: boolean;
  creative_scored: boolean | null;
  cancelled_at: Date | null;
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
  operator = false,
): Promise<ArcadeSessionState> {
  const phase = gamePhase(
    session.starts_at?.getTime() ?? null,
    session.server_now.getTime(),
    plan,
  );
  try {
    return await buildSnapshot(code, session, plan, phase, token, operator);
  } catch (error) {
    if (error instanceof SessionStateError) throw error;
    throw new SessionStateError(session.id, phase.stage, "snapshot", error);
  }
}

async function buildSnapshot(
  code: string,
  session: SessionRow,
  plan: GamePlan,
  phase: ReturnType<typeof gamePhase<GamePlan[number]["game"]>>,
  token?: string,
  operator = false,
): Promise<ArcadeSessionState> {
  const db = await database();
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
  const creative = takesPlan(plan, session.starts_at?.getTime() ?? 0);
  const takes =
    creative && phase.stage.startsWith("takes")
      ? await takesSnapshot(
          session.id,
          creative,
          phase.stage,
          session.takes_assigned,
          token,
          operator,
        )
      : undefined;
  let creativeScored = session.creative_scored;
  const finished = phase.stage === "results";
  if (finished && !session.finalized_at) {
    try {
      const [result] = await db.query<{ ok: boolean }>(
        "select rally.finalize_bucket($1) as ok",
        [session.id],
      );
      if (creative && result.ok) {
        const [scored] = await db.query<{ creative_scored: boolean }>(
          "select creative_scored from rally.sessions where id = $1",
          [session.id],
        );
        creativeScored = scored.creative_scored;
      }
      if (!result.ok)
        throw new Error("Bucket Blitz finalization did not complete.");
    } catch (error) {
      throw new SessionStateError(
        session.id,
        phase.stage,
        "finalization",
        error,
      );
    }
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
  const continuous = round.scoring === "continuous";
  const championship = continuous || round.scoring === "championship";
  const slot =
    phase.stage === "bucketBlitz" && session.starts_at
      ? shotSlot(
          round,
          session.starts_at.getTime(),
          session.server_now.getTime(),
        )
      : null;
  const nextOrdinal = slot?.ordinal ?? player?.attempts ?? 0;
  const hoop =
    !continuous &&
    phase.stage === "bucketBlitz" &&
    player &&
    (!slot || (player.ordinal ?? -1) < slot.ordinal)
      ? bucketHoop(round, nextOrdinal)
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
        rank: number | null;
        performance: number | null;
        rewardReference: string | null;
        distributedAt: Date | null;
        creativePerformance: number | null;
      }>(
        `select p.display_name as "displayName", score.points as baskets,
       count(s.ordinal)::int as "completedAttempts", coalesce(sum(s.precision), 0)::int as "precisionTotal",
       p.identity_hash = $2 as yours,
       memory.correct as "correctPositions", memory.perfect as "perfectSequences",
       memory.attempted as "attemptedSequences",
       championship.rank, championship.numerator::float8 / championship.denominator as performance,
       case when $4::boolean or p.identity_hash = $2 then championship.reward_reference end as "rewardReference",
       case when $4::boolean or p.identity_hash = $2 then championship.distributed_at end as "distributedAt",
       championship.creative_performance::float8 as "creativePerformance"
       from rally.scores score
       join rally.session_participants p on p.id = score.participant_id
       left join rally.bucket_shots s on s.participant_id = p.id
       left join rally.championship_results championship on championship.session_id = p.session_id and championship.participant_id = p.id
       cross join lateral (
         select coalesce(sum(c.correct_prefix), 0)::int as correct,
           (count(*) filter (where c.correct_prefix = jsonb_array_length(c.positions)))::int as perfect,
           count(*)::int as attempted
         from rally.clutch_submissions c where c.participant_id = p.id
       ) memory
       where score.session_id = $1
       group by p.id, score.points, championship.session_id, championship.participant_id, memory.correct, memory.perfect, memory.attempted
       order by championship.rank nulls last, case when $3::boolean then 0 else score.points end desc, p.display_name, p.id`,
        [
          session.id,
          token ? digest(token) : "",
          Boolean(memory && round.scoring !== "timed"),
          operator,
        ],
      )
    : null;
  const winner = results?.find((row) => row.rank === 1);
  const own = results?.find((row) => row.yours);
  if (creativeScored && own && own.creativePerformance === null && token) {
    const [personal] = await db.query<{ score: number }>(
      `select coalesce((e.wins + 2)::float8 / (e.completed + 4), 0) as score
       from rally.session_participants p left join rally.takes_exposures e
       on e.session_id = p.session_id and e.participant_id = p.id
       where p.session_id = $1 and p.identity_hash = $2`,
      [session.id, digest(token)],
    );
    own.creativePerformance = personal?.score ?? 0;
  }
  return {
    format: "arcade",
    ...(creative ? { fullRally: true } : {}),
    ...(takes ? { takes } : {}),
    ...(championship ? { championshipDemo: true } : {}),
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
            displayName: safeDisplayName(player.name),
            completedAttempts: player.attempts,
            baskets: player.baskets,
            attempt: hoop
              ? {
                  id: attemptId(session.id, token, nextOrdinal),
                  ordinal: nextOrdinal,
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
              continuous || round.scoring === "timed"
                ? null
                : round.attempts.length,
            ...(continuous ? { continuousHoop: round.attempts[0] } : {}),
            completedAttempts: activity.attempts,
            ...(slot ? { slot } : {}),
            baskets: activity.baskets,
          },
    clutch,
    ...(finished && session.starts_at && championship
      ? {
          championship: {
            revealAt: new Date(
              session.starts_at.getTime() +
                plan.reduce((seconds, stage) => seconds + stage.seconds, 0) *
                  1000 +
                4000,
            ).toISOString(),
            winner: winner ? safeDisplayName(winner.displayName) : null,
            ...(creative ? { creativeScored: Boolean(creativeScored) } : {}),
            distributedAt: winner?.distributedAt?.toISOString() ?? null,
            rewardReference: winner?.rewardReference ?? null,
          },
        }
      : {}),
    clutchTotalPositions,
    results:
      results?.map((row) => ({
        displayName: safeDisplayName(row.displayName),
        baskets: row.baskets,
        completedAttempts: row.completedAttempts,
        precisionTotal: row.precisionTotal,
        yours: row.yours,
        ...(row.creativePerformance !== null
          ? { creativePerformance: row.creativePerformance }
          : {}),
        ...(row.rank !== null && row.performance !== null
          ? { rank: row.rank, performance: row.performance }
          : {}),
        clutch: memory
          ? {
              correctPositions: row.correctPositions,
              perfectSequences: row.perfectSequences,
              attemptedSequences: row.attemptedSequences,
            }
          : null,
      })) ?? null,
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
  if (round.scoring === "continuous") return "invalid";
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

export async function saveContinuousShot(
  code: string,
  token: string,
  shot: ContinuousShotRequest,
) {
  const db = await database();
  const [session] = await db.query<{ id: string; game_plan: GamePlan | null }>(
    "select id, game_plan from rally.sessions where join_code = $1",
    [code],
  );
  if (!session) return "missing";
  const round = session.game_plan?.[0];
  const hoop = round?.scoring === "continuous" ? round.attempts[0] : null;
  if (!hoop) return "invalid";
  const { made, precision } = evaluateShot(shot, hoop);
  const [receipt] = await db.query<
    Omit<ContinuousShotReceipt, "shotId"> & { outcome: string }
  >("select * from rally.save_continuous_shot($1,$2,$3,$4,$5,$6,$7,$8)", [
    session.id,
    digest(token),
    shot.shotId,
    shot.directionX,
    shot.directionY,
    shot.power,
    made,
    precision,
  ]);
  const { outcome, ...result } = receipt;
  return outcome === "ok" ? { shotId: shot.shotId, ...result } : outcome;
}
