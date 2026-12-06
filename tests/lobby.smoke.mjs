import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

const base = process.env.TERPRALLY_TEST_URL ?? "http://localhost:3000";
const operator = process.env.DEMO_OPERATOR_TOKEN;

function lobby(path = "", options) {
  return fetch(new URL(`/api/events/demo${path}`, base), options);
}

function join(cookie, displayName) {
  return lobby("/join", {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ displayName }),
  });
}

test("independent participants share the schedule and counts but keep separate identities", async () => {
  assert.ok(operator, "Set DEMO_OPERATOR_TOKEN for the app and test process.");
  const [a, b, c] = await Promise.all([lobby(), lobby(), lobby()]);
  assert.equal(a.status, 200);
  const initial = await a.json();
  assert.equal(
    initial.participantCount,
    0,
    "Run against a fresh demo database.",
  );
  assert.equal(initial.stage, "lobby");
  assert.match(a.headers.get("set-cookie"), /HttpOnly/i);
  assert.match(a.headers.get("cache-control"), /no-store/i);
  const cookie = (response) => response.headers.get("set-cookie").split(";")[0];
  const first = cookie(a);
  const second = cookie(b);
  assert.notEqual(first, second);

  assert.equal((await join("", "No session")).status, 400);
  assert.equal((await join(first, " ")).status, 400);
  const joins = await Promise.all([
    join(first, "Judge One"),
    join(first, "Judge One"),
    join(second, "Judge Two"),
  ]);
  assert.deepEqual(
    joins.map((response) => response.status),
    [200, 200, 200],
  );

  const status = async (identity) =>
    (await lobby("", { headers: { cookie: identity } })).json();
  assert.equal((await status(first)).participant.displayName, "Judge One");
  const secondUser = await status(second);
  assert.equal(secondUser.participant.displayName, "Judge Two");
  assert.equal(secondUser.participantCount, 2);
  assert.equal((await status(cookie(c))).participant, null);

  assert.equal((await lobby("/start", { method: "POST" })).status, 401);
  const start = () =>
    lobby("/start", {
      method: "POST",
      headers: { authorization: `Bearer ${operator}` },
    });
  const scheduled = await start();
  assert.equal(scheduled.status, 200);
  const snapshot = await scheduled.json();
  assert.equal(snapshot.stage, "lobby");
  assert.equal(
    (await (await start()).json()).stageEndsAt,
    snapshot.stageEndsAt,
  );
  await setTimeout(
    Math.max(
      0,
      Date.parse(snapshot.stageEndsAt) - Date.parse(snapshot.serverNow),
    ) + 200,
  );

  const [liveA, liveB] = await Promise.all([status(first), status(second)]);
  assert.equal(liveA.stage, "trivia");
  assert.equal(liveA.stageEndsAt, liveB.stageEndsAt);
  assert.equal((await join(cookie(c), "Late Judge")).status, 409);
  assert.equal((await join(first, "New Name")).status, 200);
  assert.equal((await status(first)).participant.displayName, "Judge One");
});
