import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { Lobby, Mode } from "@/competition/contracts";
import { getPhase } from "@/competition/timeline";
import { database } from "./db";
import { operatorToken } from "./env";

const cookieName = "terprally_demo";
const sessionPattern = /^[a-f0-9]{64}$/;

function session(request: NextRequest) {
  const value = request.cookies.get(cookieName)?.value;
  return value && sessionPattern.test(value) ? value : undefined;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function snapshot(token?: string): Promise<Lobby> {
  const db = await database();
  const [row] = await db.query<{
    opponent: string;
    tipoff_at: Date;
    venue: string;
    reward_title: string;
    simulated: boolean;
    mode: Mode;
    halftime_at: Date | null;
    server_now: Date;
    participant_count: number;
    display_name: string | null;
  }>(
    `select e.*, statement_timestamp() as server_now,
      (select count(*)::int from rally.participants where event_slug = e.slug) as participant_count,
      (select display_name from rally.participants where event_slug = e.slug and session_hash = $1) as display_name
      from rally.events e where e.slug = 'demo'`,
    [token ? digest(token) : ""],
  );
  if (!row) throw new Error("Demo event has not been seeded.");

  return {
    event: {
      opponent: row.opponent,
      tipoffAt: row.tipoff_at.toISOString(),
      venue: row.venue,
      reward: row.reward_title,
      simulated: row.simulated,
      mode: row.mode,
    },
    participantCount: row.participant_count,
    participant: row.display_name ? { displayName: row.display_name } : null,
    serverNow: row.server_now.toISOString(),
    ...getPhase(
      row.halftime_at?.getTime() ?? null,
      row.server_now.getTime(),
      row.mode,
    ),
  };
}

function respond(body: Lobby | { error: string }, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function unavailable(error: unknown) {
  console.error(
    "TerpRally lobby unavailable",
    error instanceof Error ? error.name : "Unknown error",
  );
  return respond({ error: "The lobby is temporarily unavailable." }, 503);
}

export async function getLobby(request: NextRequest) {
  try {
    const existing = session(request);
    const token = existing ?? randomBytes(32).toString("hex");
    const response = respond(await snapshot(token));
    if (!existing) {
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

export async function joinLobby(request: NextRequest) {
  const token = session(request);
  if (!token) return respond({ error: "Open the lobby before joining." }, 400);
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    return respond({ error: "Send a JSON display name." }, 400);
  }
  const input = await request.json().catch(() => null);
  const name =
    typeof input?.displayName === "string" ? input.displayName.trim() : "";
  const length = [...name].length;
  if (length < 2 || length > 24 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    return respond(
      { error: "Enter a display name with 2–24 visible characters." },
      400,
    );
  }

  try {
    const db = await database();
    const [result] = await db.query<{ joined: boolean }>(
      "select rally.join_event('demo', $1, $2) as joined",
      [digest(token), name],
    );
    if (!result.joined)
      return respond({ error: "Registration has closed." }, 409);
    return respond(await snapshot(token));
  } catch (error) {
    return unavailable(error);
  }
}

export async function startLobby(request: NextRequest) {
  try {
    const expected = operatorToken();
    const presented = request.headers.get("authorization");
    if (
      !expected ||
      !presented ||
      !timingSafeEqual(
        Buffer.from(digest(presented)),
        Buffer.from(digest(`Bearer ${expected}`)),
      )
    ) {
      return respond({ error: "Operator authorization required." }, 401);
    }

    const db = await database();
    await db.query(
      `update rally.events set halftime_at = clock_timestamp() + interval '5 seconds'
       where slug = 'demo' and simulated and halftime_at is null`,
    );
    return respond(await snapshot(session(request)));
  } catch (error) {
    return unavailable(error);
  }
}
