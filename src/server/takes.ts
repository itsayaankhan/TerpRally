import "server-only";
import type { ArcadeSessionState } from "@/competition/contracts";
import type { GamePlan } from "@/competition/game-plan";
import { database } from "./db";
import { moderateText } from "./moderation";
import { digest } from "./presenter";

export function takesPlan(plan: GamePlan, startsAt: number) {
  let start = startsAt;
  let prompt = "";
  let submitAt = 0;
  for (const phase of plan) {
    if (phase.game === "takesIntro") prompt = phase.prompt;
    if (phase.game === "takesSubmit") submitAt = start;
    if (phase.game === "takesVote")
      return {
        prompt,
        submitAt,
        voteAt: start,
        closesAt: start + phase.seconds * 1000,
      };
    start += phase.seconds * 1000;
  }
  return null;
}

const iso = (ms: number) => new Date(ms).toISOString();

export async function takesSnapshot(
  id: string,
  takes: NonNullable<ReturnType<typeof takesPlan>>,
  stage: ArcadeSessionState["stage"],
  assigned: boolean,
  token?: string,
  operator = false,
): Promise<ArcadeSessionState["takes"]> {
  const db = await database();
  const voting = stage === "takesVote";
  if (voting && !assigned) {
    const [result] = await db.query<{ sqlstate: string | null }>(
      "select rally.assign_takes_or_fallback($1, $2) as sqlstate",
      [id, iso(takes.voteAt)],
    );
    if (result.sqlstate)
      console.warn("TerpRally voting assignment fell back", {
        sessionId: id,
        phase: stage,
        sqlState: result.sqlstate,
      });
  }
  const [counts] = await db.query<{
    responses: number;
    votes: number;
    assigned: number;
    submitted: boolean;
  }>(
    `select
      (select count(*)::int from rally.takes_responses where session_id = $1 and not hidden) as responses,
      (select count(vote)::int from rally.valid_takes_matches where session_id = $1) as votes,
      (select count(*)::int from rally.valid_takes_matches where session_id = $1) as assigned,
      exists(select 1 from rally.takes_responses r join rally.session_participants p on p.id = r.participant_id
        where r.session_id = $1 and p.identity_hash = $2) as submitted`,
    [id, token ? digest(token) : ""],
  );
  if (voting && counts.assigned === 0) {
    const [row] = await db.query<{
      game_plan: GamePlan | null;
      now: Date;
    }>(
      "select game_plan, clock_timestamp() as now from rally.sessions where id = $1 and finalized_at is null and cancelled_at is null",
      [id],
    );
    if (row?.game_plan) {
      const elapsedSeconds = Math.max(
        1,
        Math.ceil((row.now.getTime() - takes.voteAt) / 1000),
      );
      const targetSeconds = elapsedSeconds + 3;
      let changed = false;
      const updatedPlan = row.game_plan.map((phase) => {
        if (phase.game === "takesVote" && phase.seconds > targetSeconds) {
          changed = true;
          return { ...phase, seconds: targetSeconds };
        }
        return phase;
      });
      if (changed) {
        await db.query(
          "update rally.sessions set game_plan = $2::text::jsonb where id = $1 and finalized_at is null and cancelled_at is null",
          [id, JSON.stringify(updatedPlan)],
        );
      }
    }
  }
  const [match] =
    voting && token
      ? await db.query<{ id: string; left: string; right: string }>(
          `select m.id, l.body as "left", r.body as "right" from rally.valid_takes_matches m
      join rally.takes_responses l on m.left_id = l.id
      join rally.takes_responses r on m.right_id = r.id
      join rally.session_participants p on p.id = m.voter_id
      where m.session_id = $1 and p.identity_hash = $2 and m.vote is null order by m.ordinal limit 1`,
          [id, digest(token)],
        )
      : [];
  const moderation = operator
    ? {
        entries: await db.query<{ id: string; text: string; hidden: boolean }>(
          "select id, body as text, hidden from rally.takes_responses where session_id = $1 order by id",
          [id],
        ),
        rejected: (
          await db.query<{ total: number }>(
            `select coalesce(sum(t.rejected), 0)::int as total from rally.takes_throttle t
       join rally.session_participants p on p.id = t.participant_id where p.session_id = $1`,
            [id],
          )
        )[0].total,
      }
    : undefined;
  return {
    prompt: takes.prompt,
    ...counts,
    matchup: match ?? null,
    ...(moderation ? { moderation } : {}),
  };
}

export async function mutateTake(
  code: string,
  action: "take" | "vote" | "hide",
  input: Record<string, unknown>,
  token?: string,
) {
  const db = await database();
  const [session] = await db.query<{
    id: string;
    starts_at: Date | null;
    game_plan: GamePlan | null;
    now: Date;
    joined: boolean;
    cancelled_at: Date | null;
  }>(
    `select id, starts_at, game_plan, clock_timestamp() as now, cancelled_at, exists(
      select 1 from rally.session_participants p where p.session_id = s.id and p.identity_hash = $2
    ) as joined from rally.sessions s where join_code = $1`,
    [code, token ? digest(token) : ""],
  );
  if (!session?.game_plan) return "missing";
  if (!session.starts_at || session.cancelled_at) return "closed";
  const takes = takesPlan(session.game_plan, session.starts_at.getTime());
  if (!takes) return "missing";
  if (action === "hide") {
    if (!isUuid(input.id) || session.now.getTime() >= takes.closesAt)
      return "invalid";
    const [result] = await db.query<{ ok: boolean }>(
      "select rally.hide_take($1,$2,$3) as ok",
      [session.id, input.id, iso(takes.closesAt)],
    );
    return result.ok ? "ok" : "invalid";
  }
  if (!session.joined || !token) return "not_joined";
  if (action === "take") {
    if (
      session.now.getTime() < takes.submitAt ||
      session.now.getTime() >= takes.voteAt
    )
      return "closed";
    const clean = moderateText(input.text, 1, 120);
    if (clean.error === "length") return "length";
    const [result] = await db.query<{ outcome: string }>(
      "select rally.save_take($1,$2,$3,$4,$5) as outcome",
      [
        session.id,
        digest(token),
        iso(takes.submitAt),
        iso(takes.voteAt),
        clean.text ?? null,
      ],
    );
    if (result.outcome === "ok") {
      await maybeAdvanceTakesPhase(
        session.id,
        session.game_plan,
        "takesSubmit",
        takes.submitAt,
        session.now.getTime(),
      );
    }
    return result.outcome;
  }
  if (
    session.now.getTime() < takes.voteAt ||
    session.now.getTime() >= takes.closesAt
  )
    return "closed";
  if (!isUuid(input.id) || (input.side !== "left" && input.side !== "right"))
    return "invalid";
  const [result] = await db.query<{ outcome: string }>(
    "select rally.vote_take($1,$2,$3,$4,$5,$6) as outcome",
    [
      session.id,
      digest(token),
      iso(takes.voteAt),
      iso(takes.closesAt),
      input.id,
      input.side === "left",
    ],
  );
  if (result.outcome === "ok") {
    await maybeAdvanceTakesPhase(
      session.id,
      session.game_plan,
      "takesVote",
      takes.voteAt,
      session.now.getTime(),
    );
  }
  return result.outcome;
}

async function maybeAdvanceTakesPhase(
  sessionId: string,
  plan: GamePlan,
  phaseName: "takesSubmit" | "takesVote",
  phaseStartMs: number,
  nowMs: number,
) {
  const db = await database();
  const [status] = await db.query<{ done: boolean }>(
    phaseName === "takesSubmit"
      ? `select
           (select count(*)::int from rally.session_participants where session_id = $1) > 0
           and (select count(*)::int from rally.takes_responses where session_id = $1) >=
               (select count(*)::int from rally.session_participants where session_id = $1) as done`
      : `select
           (select count(*)::int from rally.valid_takes_matches where session_id = $1) > 0
           and not exists(
             select 1 from rally.valid_takes_matches where session_id = $1 and vote is null
           ) as done`,
    [sessionId],
  );
  if (!status?.done) return;
  const elapsedSeconds = Math.max(1, Math.ceil((nowMs - phaseStartMs) / 1000));
  const targetSeconds = elapsedSeconds + 1;
  let changed = false;
  const updatedPlan = plan.map((phase) => {
    if (phase.game === phaseName && phase.seconds > targetSeconds) {
      changed = true;
      return { ...phase, seconds: targetSeconds };
    }
    return phase;
  });
  if (!changed) return;
  await db.query(
    `update rally.sessions set game_plan = $2::text::jsonb
     where id = $1 and finalized_at is null and cancelled_at is null`,
    [sessionId, JSON.stringify(updatedPlan)],
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
  );
}
