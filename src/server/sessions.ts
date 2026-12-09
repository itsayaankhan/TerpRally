import "server-only";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isJoinCode, normalizeJoinCode } from "@/competition/codes";
import type { PublicQuestion, SessionState } from "@/competition/contracts";
import { demonstration } from "@/competition/defaults";
import { placements } from "@/competition/results";
import { visibleText } from "@/competition/text";
import { getPhaseOne } from "@/competition/timeline";
import { database } from "./db";
import { authorized, digest } from "./presenter";
import {
  bucketSnapshot,
  saveBucketShot,
  saveContinuousShot,
  type SessionRow,
} from "./bucket";
import { isShotInput } from "@/competition/bucket-blitz";
import { saveClutchPlay } from "./clutch";
import { isMemoryInput } from "@/competition/clutch-time";
import { rallyPlan } from "@/competition/game-plan";

import { prompts } from "@/competition/terp-takes";
import { moderateText, safeDisplayName } from "./moderation";
import { mutateTake } from "./takes";
import { SessionStateError, sqlState } from "./session-errors";

const cookieName = "terprally_player";
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function identity(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}

function respond(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function fail(error: string, status: number) {
  return respond({ error }, status);
}

async function json(
  request: NextRequest,
): Promise<Record<string, unknown> | null> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return null;
  const data: unknown = await request.json().catch(() => null);
  return data && typeof data === "object" && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;
}

async function snapshot(
  code: string,
  token?: string,
  operator = false,
): Promise<SessionState | "cancelled" | null> {
  const db = await database();
  const [session] = await db.query<SessionRow & Record<string, unknown>>(
    `select *, clock_timestamp() as server_now from rally.sessions where join_code = $1`,
    [code],
  );
  if (!session) return null;
  if (session.cancelled_at) return "cancelled";
  if (session.game_plan)
    return bucketSnapshot(code, session, session.game_plan, token, operator);

  const phase = getPhaseOne(
    session.starts_at?.getTime() ?? null,
    session.server_now.getTime(),
    session.trivia_seconds,
  );
  const finished = phase.stage === "results";
  if (finished && !session.finalized_at) {
    const [result] = await db.query<{ finalized: boolean }>(
      "select rally.finalize_session($1) as finalized",
      [code],
    );
    if (!result.finalized) throw new Error("Session is not finalized.");
  }

  const [question] =
    phase.stage === "lobby"
      ? []
      : await db.query<
          { [Key in keyof PublicQuestion]: PublicQuestion[Key] } & {
            correctIndex?: number;
          }
        >(
          `select id, round, prompt, choices, points${finished ? ', correct_index as "correctIndex"' : ""}
      from rally.${finished ? "questions" : "public_questions"}
      where session_id = $1 and round = 'trivia' and position = 1`,
          [session.id],
        );

  const participants = await db.query<{
    displayName: string;
    yours: boolean;
    choiceIndex: number | null;
    score: number;
  }>(
    `select p.display_name as "displayName", p.identity_hash = $2 as yours,
       a.choice_index as "choiceIndex"${finished ? ", s.points as score" : ""}
     from rally.session_participants p
     left join rally.answers a on a.participant_id = p.id and p.identity_hash = $2
     ${finished ? "join rally.scores s on s.participant_id = p.id" : ""}
     where p.session_id = $1 order by p.joined_at, p.id`,
    [session.id, token ? digest(token) : ""],
  );

  const player = participants.find(({ yours }) => yours);
  return {
    format: "legacyTrivia",
    session: {
      id: session.id,
      code,
      status: finished
        ? "completed"
        : phase.stage === "trivia"
          ? "live"
          : "lobby",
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
    participantCount: participants.length,
    participants: participants.map(({ displayName }) => ({
      displayName: safeDisplayName(displayName),
    })),
    participant: player
      ? {
          displayName: safeDisplayName(player.displayName),
          choiceIndex: player.choiceIndex,
        }
      : null,
    question: question ?? null,
    results: finished
      ? placements(
          participants.map(({ displayName, score, yours }) => ({
            displayName: safeDisplayName(displayName),
            score,
            yours,
          })),
        )
      : null,
  };
}

function unavailable(error: unknown, action: string, code?: string) {
  const requestId = randomUUID();
  const context = error instanceof SessionStateError ? error : undefined;
  const cause = context?.cause ?? error;
  console.error(
    JSON.stringify({
      event: "TerpRally session unavailable",
      requestId,
      action,
      code,
      sessionId: context?.sessionId,
      phase: context?.phase,
      step: context?.step,
      errorType: cause instanceof Error ? cause.name : typeof cause,
      sqlState: sqlState(cause),
      missingColumn:
        sqlState(cause) === "42703" && cause instanceof Error
          ? /^column "?(\w+(?:\.\w+)?)"? does not exist$/.exec(
              cause.message,
            )?.[1]
          : undefined,
      frames:
        cause instanceof Error
          ? cause.stack?.split("\n").slice(1, 5)
          : undefined,
    }),
  );
  const codeValue =
    cause && typeof cause === "object" && "code" in cause
      ? cause.code
      : undefined;
  const state = sqlState(cause);
  const temporary =
    state?.startsWith("08") ||
    ["57P01", "57P03", "40001", "40P01", "53300"].includes(state ?? "") ||
    [
      "ECONNREFUSED",
      "ECONNRESET",
      "ETIMEDOUT",
      "EPIPE",
      "CONNECT_TIMEOUT",
    ].includes(String(codeValue ?? ""));
  const response = fail(
    temporary
      ? "The session is temporarily unavailable."
      : `The server could not read or update this rally. Share reference ${requestId} with the presenter.`,
    temporary ? 503 : 500,
  );
  response.headers.set("X-Request-ID", requestId);
  return response;
}

export async function createSession(request: NextRequest) {
  try {
    if (!authorized(request))
      return fail("Operator authorization required.", 401);
    const input = await json(request);
    if (!input) return fail("Send a JSON event configuration.", 400);

    const opponent = visibleText(
      input.opponent ?? demonstration.opponent,
      2,
      48,
    );
    const venue = visibleText(input.venue ?? demonstration.venue, 2, 48);
    const reward = visibleText(input.reward ?? demonstration.reward, 2, 80);
    const mode = input.mode ?? demonstration.mode;
    const tipoff = input.tipoffAt ?? demonstration.tipoffAt;
    if (
      !opponent ||
      !venue ||
      !reward ||
      (mode !== "standard" && mode !== "accelerated" && mode !== "showcase") ||
      typeof tipoff !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
        tipoff,
      ) ||
      !Number.isFinite(Date.parse(tipoff))
    ) {
      return fail(
        "Check the event fields and provide a tipoff with a timezone.",
        400,
      );
    }
    const title = visibleText(input.eventTitle ?? "Maryland Halftime", 2, 80);
    if (!title)
      return fail("Enter an event title with 2–80 visible characters.", 400);

    const plan = rallyPlan(mode, randomInt, prompts[randomInt(prompts.length)]);
    const db = await database();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = Array.from(
        { length: 6 },
        () => alphabet[randomInt(alphabet.length)],
      ).join("");
      try {
        const [created] = await db.query<{ id: string }>(
          `insert into rally.sessions
            (join_code, opponent, tipoff_at, venue, mode, reward_title, reward_note, event_title, game_plan, trivia_seconds)
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::jsonb, 20) returning id`,
          [
            code,
            opponent,
            new Date(tipoff).toISOString(),
            venue,
            mode,
            reward,
            demonstration.rewardNote,
            title,
            JSON.stringify(plan),
          ],
        );
        return respond(
          {
            id: created.id,
            code,
            joinPath: `/play/${code}`,
            boardPath: `/board/${code}`,
          },
          201,
        );
      } catch (error) {
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === "23505"
        ))
          throw error;
      }
    }
    return fail("Could not allocate a join code. Try again.", 503);
  } catch (error) {
    return unavailable(error, "create");
  }
}

type SessionAction =
  "read" | "join" | "answer" | "start" | "shot" | "play" | "cancel";

export async function takesAction(
  request: NextRequest,
  rawCode: string,
  action: "take" | "vote" | "hide" | "distribute",
) {
  const code = normalizeJoinCode(rawCode);
  if (!isJoinCode(code)) return fail("Session not found.", 404);
  try {
    if ((action === "hide" || action === "distribute") && !authorized(request))
      return fail("Operator authorization required.", 401);
    if (action === "distribute") {
      const db = await database();
      const [result] = await db.query<{ ok: boolean }>(
        "select rally.distribute_reward($1) as ok",
        [code],
      );
      return result.ok
        ? respond({ accepted: true })
        : fail("No finalized reward exists.", 409);
    }
    const token = identity(request);
    if (!token && action !== "hide")
      return fail("Join the rally before playing.", 403);
    const input = await json(request);
    if (!input) return fail("Invalid request.", 400);
    const outcome = await mutateTake(code, action, input, token);
    switch (outcome) {
      case "ok":
        return respond({ accepted: true });
      case "moderated":
        return fail(
          "Keep it game-day friendly! Please revise your response before submitting.",
          422,
        );
      case "limited":
        return fail("Take a few seconds before submitting again.", 429);
      case "length":
        return fail("Enter a response between 1 and 120 characters.", 400);
      case "not_joined":
        return fail("Join the rally before playing.", 403);
      case "missing":
        return fail("Terp Takes is unavailable.", 404);
      case "closed":
        return fail("This phase has ended.", 409);
      case "duplicate":
        return fail("Your submission was already saved.", 409);
      default:
        return fail("That option is no longer available.", 409);
    }
  } catch (error) {
    return unavailable(error, action, code);
  }
}

export async function handleSession(
  request: NextRequest,
  rawCode: string,
  action: SessionAction,
) {
  const code = normalizeJoinCode(rawCode);
  try {
    if ((action === "start" || action === "cancel") && !authorized(request))
      return fail("Operator authorization required.", 401);
    if (!isJoinCode(code)) return fail("Session not found.", 404);

    if (action === "cancel") {
      const db = await database();
      const [cancelled] = await db.query<{ id: string }>(
        `update rally.sessions set cancelled_at = coalesce(cancelled_at, clock_timestamp())
         where join_code = $1 and game_plan is not null and finalized_at is null
         and (starts_at is null or clock_timestamp() < starts_at + make_interval(secs => (
           select sum((phase->>'seconds')::int)::int from jsonb_array_elements(game_plan) phase
         )))
         returning id`,
        [code],
      );
      return cancelled
        ? respond({ cancelled: true })
        : fail("Only an unfinished arcade session can be cancelled.", 409);
    }

    const publicView =
      action === "start" ||
      ["board", "operator"].includes(
        request.nextUrl.searchParams.get("view") ?? "",
      );
    if (
      request.nextUrl.searchParams.get("view") === "operator" &&
      !authorized(request)
    )
      return fail("Operator authorization required.", 401);
    const existing = publicView ? undefined : identity(request);
    const token =
      action === "read" && !publicView
        ? (existing ?? randomBytes(32).toString("hex"))
        : existing;

    if (action === "join" || action === "answer") {
      if (!token) return fail("Open the player lobby first.", 400);
      const input = await json(request);
      if (!input) return fail("Send a JSON request.", 400);
      const screened =
        action === "join" ? moderateText(input.displayName, 2, 24) : null;
      const name = screened?.text;
      if (screened?.error === "moderation")
        return fail(
          "Keep it game-day friendly! Please choose another name.",
          422,
        );
      const choice = input.choiceIndex;
      if (action === "join" && !name)
        return fail("Enter 2–24 visible characters.", 400);
      if (
        action === "answer" &&
        (typeof choice !== "number" ||
          !Number.isInteger(choice) ||
          choice < 0 ||
          choice > 2147483647)
      ) {
        return fail("Select a valid answer.", 400);
      }
      const db = await database();
      const [result] = await db.query<{ outcome: string }>(
        action === "join"
          ? "select rally.join_session($1, $2, $3) as outcome"
          : "select rally.submit_answer($1, $2, $3) as outcome",
        [code, digest(token), action === "join" ? name : choice],
      );
      switch (result.outcome) {
        case "ok":
          break;
        case "missing":
          return fail("Session not found.", 404);
        case "closed":
          return fail(
            action === "join"
              ? "Registration has closed."
              : "The question is closed.",
            409,
          );
        case "not_joined":
          return fail("Join the session before answering.", 403);
        case "duplicate":
          return fail("Your answer is already locked.", 409);
        case "invalid":
          return fail("Select a valid answer.", 400);
        default:
          throw new Error("Unexpected session mutation result.");
      }
    }

    if (action === "shot") {
      if (!token) return fail("Open the player lobby first.", 400);
      const input = await json(request);
      if (input && "shotId" in input) {
        if (
          typeof input.shotId !== "string" ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(
            input.shotId,
          ) ||
          "attemptId" in input ||
          (input.releasedAtMs !== undefined &&
            (typeof input.releasedAtMs !== "number" ||
              !Number.isSafeInteger(input.releasedAtMs) ||
              input.releasedAtMs < 0)) ||
          !isShotInput(input)
        )
          return fail("Send a valid shooting gesture and shot ID.", 400);
        const result = await saveContinuousShot(code, token, {
          shotId: input.shotId,
          releasedAtMs:
            typeof input.releasedAtMs === "number"
              ? input.releasedAtMs
              : undefined,
          directionX: input.directionX,
          directionY: input.directionY,
          power: input.power,
        });
        if (typeof result !== "string") return respond(result);
        switch (result) {
          case "missing":
            return fail("Session not found.", 404);
          case "closed":
            return fail("Bucket Blitz is closed.", 409);
          case "duplicate":
            return fail(
              "That shot ID was already used for another gesture.",
              409,
            );
          case "limited":
            return fail("Shoot again in a moment.", 429);
          case "not_joined":
            return fail("Join the session before shooting.", 403);
          default:
            return fail("This shot is unavailable.", 400);
        }
      }
      if (
        !input ||
        typeof input.attemptId !== "string" ||
        !/^[a-f0-9]{64}$/.test(input.attemptId) ||
        (input.ordinal !== undefined &&
          (typeof input.ordinal !== "number" ||
            !Number.isInteger(input.ordinal) ||
            input.ordinal < 0 ||
            input.ordinal > 2147483647)) ||
        !isShotInput(input)
      ) {
        return fail("Send a valid shooting gesture and attempt ID.", 400);
      }
      const outcome = await saveBucketShot(code, token, {
        attemptId: input.attemptId,
        ordinal: typeof input.ordinal === "number" ? input.ordinal : undefined,
        directionX: input.directionX,
        directionY: input.directionY,
        power: input.power,
      });
      switch (outcome) {
        case "ok":
          break;
        case "missing":
          return fail("Session not found.", 404);
        case "closed":
          return fail("Bucket Blitz is closed.", 409);
        case "duplicate":
          return fail("This shot was already saved.", 409);
        case "not_joined":
          return fail("Join the session before shooting.", 403);
        case "invalid":
          return fail("This shooting attempt is unavailable.", 400);
        default:
          throw new Error("Unexpected shot outcome.");
      }
    }

    if (action === "play") {
      if (!token) return fail("Open the player lobby first.", 400);
      const input = await json(request);
      if (
        !input ||
        typeof input.ordinal !== "number" ||
        !Number.isInteger(input.ordinal) ||
        input.ordinal < 0 ||
        input.ordinal >= 3 ||
        !isMemoryInput(input.positions)
      ) {
        return fail("Send a valid Clutch Time play.", 400);
      }
      switch (
        await saveClutchPlay(code, token, input.ordinal, input.positions)
      ) {
        case "ok":
          break;
        case "missing":
          return fail("Clutch Time is unavailable.", 404);
        case "closed":
          return fail("This play is outside its submission window.", 409);
        case "duplicate":
          return fail("This play is already locked.", 409);
        case "not_joined":
          return fail("Join the session before submitting.", 403);
        case "invalid":
          return fail("Enter a valid set of court positions.", 400);
        default:
          throw new Error("Unexpected Clutch Time submission outcome.");
      }
    }

    if (action === "start") {
      const db = await database();
      const [game] = await db.query<{ arcade: boolean }>(
        "select game_plan is not null as arcade from rally.sessions where join_code = $1",
        [code],
      );
      if (!game) return fail("Session not found.", 404);
      if (game.arcade) {
        await db.query(
          `update rally.sessions
           set starts_at = date_trunc('milliseconds', clock_timestamp()) + make_interval(secs => countdown_seconds)
           where join_code = $1 and starts_at is null and cancelled_at is null`,
          [code],
        );
      } else {
        await db.query("select * from rally.start_session($1)", [code]);
      }
    }

    const state = await snapshot(
      code,
      token,
      action === "read" &&
        request.nextUrl.searchParams.get("view") === "operator" &&
        authorized(request),
    );
    if (!state) return fail("Session not found.", 404);
    if (state === "cancelled")
      return fail("The operator ended this session.", 410);
    const response = respond(state);
    if (action === "read" && token && !existing) {
      response.cookies.set(cookieName, token, {
        httpOnly: true,
        sameSite: "lax",
        secure:
          request.nextUrl.protocol === "https:" || Boolean(process.env.VERCEL),
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }
    return response;
  } catch (error) {
    return unavailable(error, action, code);
  }
}
