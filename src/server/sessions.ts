import "server-only";
import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isJoinCode, normalizeJoinCode } from "@/competition/codes";
import type {
  Mode,
  PublicQuestion,
  SessionState,
} from "@/competition/contracts";
import { demonstration } from "@/competition/defaults";
import { placements } from "@/competition/results";
import { visibleText } from "@/competition/text";
import { getPhaseOne } from "@/competition/timeline";
import { database } from "./db";
import { operatorToken } from "./env";

const cookieName = "terprally_player";
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function identity(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}

function authorized(request: NextRequest) {
  const token = operatorToken();
  return Boolean(
    token &&
    timingSafeEqual(
      Buffer.from(digest(request.headers.get("authorization") ?? "")),
      Buffer.from(digest(`Bearer ${token}`)),
    ),
  );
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
): Promise<SessionState | null> {
  const db = await database();
  const [session] = await db.query<{
    id: string;
    opponent: string;
    tipoff_at: Date;
    venue: string;
    reward_title: string;
    reward_note: string;
    mode: Mode;
    starts_at: Date | null;
    trivia_seconds: number;
    finalized_at: Date | null;
    server_now: Date;
  }>(
    `select id, opponent, tipoff_at, venue, reward_title, reward_note, mode,
      starts_at, trivia_seconds, finalized_at, clock_timestamp() as server_now
      from rally.sessions where join_code = $1`,
    [code],
  );
  if (!session) return null;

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
    participants: participants.map(({ displayName }) => ({ displayName })),
    participant: player
      ? { displayName: player.displayName, choiceIndex: player.choiceIndex }
      : null,
    question: question ?? null,
    results: finished
      ? placements(
          participants.map(({ displayName, score, yours }) => ({
            displayName,
            score,
            yours,
          })),
        )
      : null,
  };
}

function unavailable(error: unknown) {
  console.error(
    "TerpRally session unavailable",
    error instanceof Error ? error.name : "Unknown error",
  );
  return fail("The session is temporarily unavailable.", 503);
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
      (mode !== "standard" && mode !== "accelerated") ||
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
    const seconds = input.triviaSeconds ?? demonstration.triviaSeconds[mode];
    if (
      typeof seconds !== "number" ||
      !Number.isInteger(seconds) ||
      seconds < 10 ||
      seconds > 180
    ) {
      return fail("Trivia duration must be 10–180 whole seconds.", 400);
    }

    const db = await database();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = Array.from(
        { length: 6 },
        () => alphabet[randomInt(alphabet.length)],
      ).join("");
      try {
        const [created] = await db.query<{ id: string }>(
          "select rally.create_session($1, $2, $3, $4, $5, $6, $7, $8) as id",
          [
            code,
            opponent,
            new Date(tipoff).toISOString(),
            venue,
            mode,
            reward,
            demonstration.rewardNote,
            seconds,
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
    return unavailable(error);
  }
}

type SessionAction = "read" | "join" | "answer" | "start";

export async function handleSession(
  request: NextRequest,
  rawCode: string,
  action: SessionAction,
) {
  const code = normalizeJoinCode(rawCode);
  try {
    if (action === "start" && !authorized(request))
      return fail("Operator authorization required.", 401);
    if (!isJoinCode(code)) return fail("Session not found.", 404);

    const publicView =
      action === "start" ||
      request.nextUrl.searchParams.get("view") === "board";
    const existing = publicView ? undefined : identity(request);
    const token =
      action === "read" && !publicView
        ? (existing ?? randomBytes(32).toString("hex"))
        : existing;

    if (action === "join" || action === "answer") {
      if (!token) return fail("Open the player lobby first.", 400);
      const input = await json(request);
      if (!input) return fail("Send a JSON request.", 400);
      const name = visibleText(input.displayName, 2, 24);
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

    if (action === "start") {
      const db = await database();
      await db.query("select * from rally.start_session($1)", [code]);
    }

    const state = await snapshot(code, token);
    if (!state) return fail("Session not found.", 404);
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
    return unavailable(error);
  }
}
