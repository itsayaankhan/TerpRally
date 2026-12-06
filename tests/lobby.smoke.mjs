import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";
import { positions } from "../src/competition/clutch-time.ts";
import { evaluateShot } from "../src/competition/bucket-blitz.ts";

const base = process.env.TERPRALLY_TEST_URL ?? "http://localhost:3000";
const operator = process.env.DEMO_OPERATOR_TOKEN;
const root = "/api/sessions";

function request(
  path,
  { body, cookie, token, presenter, method = "GET" } = {},
) {
  return fetch(new URL(path, base), {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(presenter ? { "x-terprally-presenter": "1" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function data(response, status = 200) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

function cookieFrom(response) {
  return response.headers.get("set-cookie").split(";")[0];
}

function waitPast(state) {
  return setTimeout(
    Date.parse(state.stageEndsAt) - Date.parse(state.serverNow) + 150,
  );
}

async function until(snapshot, predicate, timeout = 18_000) {
  const expiresAt = Date.now() + timeout;
  while (Date.now() < expiresAt) {
    const state = await snapshot();
    if (predicate(state)) return state;
    await setTimeout(120);
  }
  assert.fail("Expected synchronized phase did not arrive before timeout.");
}

test("three players complete two games with synchronized private play and immutable results", async () => {
  assert.ok(operator, "Set DEMO_OPERATOR_TOKEN for the app and test process.");
  assert.equal((await request(root, { method: "POST", body: {} })).status, 401);
  assert.equal((await request("/api/presenter")).status, 401);
  assert.equal(
    (await request("/api/presenter", { method: "POST", token: "wrong" }))
      .status,
    401,
  );
  const login = await request("/api/presenter", {
    method: "POST",
    token: operator,
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /HttpOnly/i);
  assert.match(login.headers.get("set-cookie"), /SameSite=strict/i);
  const operatorCookie = cookieFrom(login);
  assert.equal(
    (
      await request("/api/presenter", {
        cookie: operatorCookie,
        presenter: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (await request("/api/presenter", { cookie: operatorCookie })).status,
    401,
  );
  const operatorPost = (path, body = {}) =>
    request(path, {
      method: "POST",
      body,
      presenter: true,
      cookie: operatorCookie,
    });
  const create = async () =>
    data(
      await operatorPost(root, { eventTitle: "Basketball smoke test" }),
      201,
    );
  const first = await create();
  const path = `${root}/${first.code}`;
  const read = async (cookie) => data(await request(path, { cookie }));
  const board = async (cookie) =>
    data(await request(path + "?view=board", { cookie }));
  assert.equal(first.joinPath, `/play/${first.code}`);
  assert.equal(first.boardPath, `/board/${first.code}`);
  assert.equal(
    (await request(path + "/start", { method: "POST" })).status,
    401,
  );

  const names = ["Judge One", "Judge Two", "Judge Three"];
  const identities = await Promise.all(
    names.map(async () => {
      const response = await request(path);
      assert.match(response.headers.get("set-cookie"), /HttpOnly/i);
      assert.match(response.headers.get("cache-control"), /no-store/i);
      const lobby = await data(response);
      assert.equal(lobby.participantCount, 0);
      assert.equal(lobby.bucket, null);
      return cookieFrom(response);
    }),
  );
  assert.equal(new Set(identities).size, 3);
  const join = (displayName, cookie) =>
    request(path + "/join", { method: "POST", body: { displayName }, cookie });
  await Promise.all(
    names.map(async (name, index) => data(await join(name, identities[index]))),
  );
  const lobby = await board(identities[0]);
  assert.equal(lobby.participantCount, 3);
  assert.equal(lobby.participant, null);
  assert.equal("participants" in lobby, false);
  assert.equal(lobby.results, null);

  const firstId = createHash("sha256")
    .update(`bucket:${first.id}:${identities[0].split("=")[1]}:0`)
    .digest("hex");
  const shoot = (
    attemptId,
    cookie,
    power = (0.78 - 0.05) / 1.375,
    target = path,
    ordinal = 0,
  ) =>
    request(target + "/shot", {
      method: "POST",
      body: {
        attemptId,
        ordinal,
        directionX: 0,
        directionY: 1,
        power,
        made: true,
        precision: 999,
      },
      cookie,
    });
  assert.equal((await shoot(firstId, identities[0])).status, 409);
  const scheduled = await data(await operatorPost(path + "/start"));
  assert.equal(scheduled.stage, "lobby");
  assert.equal(
    (await data(await operatorPost(path + "/start"))).stageEndsAt,
    scheduled.stageEndsAt,
  );
  await waitPast(scheduled);

  const live = await Promise.all(identities.map(read));
  const [example] = live;
  assert.equal(example.stage, "bucketBlitz");
  assert.equal(example.participant.attempt.id, firstId);
  for (const snapshot of live) {
    assert.equal(snapshot.stageEndsAt, example.stageEndsAt);
    assert.deepEqual(
      snapshot.participant.attempt.hoop,
      example.participant.attempt.hoop,
    );
    assert.equal(snapshot.participant.attempt.ordinal, 0);
    assert.equal(snapshot.results, null);
  }
  assert.equal(
    new Set(live.map(({ participant }) => participant.attempt.id)).size,
    3,
  );
  assert.equal((await shoot(firstId, identities[1])).status, 400);
  assert.equal((await shoot(firstId, identities[0], 1.1)).status, 400);

  const duplicate = await Promise.all([
    shoot(firstId, identities[0]),
    shoot(firstId, identities[0]),
  ]);
  assert.deepEqual(duplicate.map(({ status }) => status).sort(), [200, 409]);
  const made = await data(duplicate.find(({ status }) => status === 200));
  assert.equal(made.participant.lastShot.precision, 1000);
  const others = await Promise.all(
    live
      .slice(1)
      .map(async (state, index) =>
        data(
          await shoot(
            state.participant.attempt.id,
            identities[index + 1],
            index === 0 ? 0.25 : (0.78 - 0.05) / 1.375,
          ),
        ),
      ),
  );
  assert.equal(others[0].participant.lastShot.made, false);
  assert.equal(others[0].participant.lastShot.precision, 0);
  assert.equal(others[1].participant.lastShot.made, true);
  assert.deepEqual((await board()).bucket, {
    totalAttempts: null,
    completedAttempts: 3,
    baskets: 2,
  });

  let refreshed = await read(identities[0]);
  assert.equal(refreshed.participant.completedAttempts, 1);
  assert.equal(refreshed.participant.lastShot.id, firstId);
  for (const ordinal of [1, 2, 3, 4, 5, 6]) {
    const { attempt } = refreshed.participant;
    assert.equal(attempt.ordinal, ordinal);
    const expected = evaluateShot(
      { directionX: 0, directionY: 1, power: 0.9 },
      attempt.hoop,
    );
    refreshed = await data(
      await shoot(attempt.id, identities[0], 0.9, path, ordinal),
    );
    assert.equal(refreshed.participant.lastShot.made, expected.made);
    assert.equal(refreshed.participant.lastShot.precision, expected.precision);
  }
  assert.equal(refreshed.participant.attempt.ordinal, 7);
  assert.equal(refreshed.stageEndsAt, example.stageEndsAt);
  assert.equal(refreshed.participant.baskets, 1);
  assert.equal(
    (
      await shoot(
        refreshed.participant.lastShot.id,
        identities[0],
        0.9,
        path,
        6,
      )
    ).status,
    409,
  );

  const second = await create();
  assert.notEqual(second.code, first.code);
  assert.equal(
    (await shoot(firstId, identities[0], 0.9, `${root}/${second.code}`)).status,
    403,
  );
  assert.equal(
    (
      await data(
        await request(`${root}/${second.code}`, { cookie: identities[0] }),
      )
    ).participantCount,
    0,
  );
  const beforeBuzzer = await read(identities[2]);
  await setTimeout(
    Date.parse(beforeBuzzer.stageEndsAt) -
      Date.parse(beforeBuzzer.serverNow) -
      500,
  );
  const buzzerAttempt = beforeBuzzer.participant.attempt;
  const buzzer = await data(
    await shoot(
      buzzerAttempt.id,
      identities[2],
      (buzzerAttempt.hoop.depth - 0.05) / 1.375,
      path,
      buzzerAttempt.ordinal,
    ),
  );
  assert.equal(buzzer.participant.lastShot.made, true);
  assert.equal(buzzer.participant.baskets, 2);
  assert.equal(buzzer.stageEndsAt, example.stageEndsAt);
  await waitPast(buzzer);
  assert.equal(
    (
      await shoot(
        buzzer.participant.attempt.id,
        identities[2],
        0.9,
        path,
        buzzer.participant.attempt.ordinal,
      )
    ).status,
    409,
  );
  const transition = await board();
  assert.equal(transition.stage, "transition");
  assert.equal(transition.results, null);
  assert.equal((await read(identities[0])).stageEndsAt, transition.stageEndsAt);

  const player = (index) => () => read(identities[index]);
  const play = (ordinal, values, cookie, target = path) =>
    request(target + "/play", {
      method: "POST",
      cookie,
      body: { ordinal, positions: values, correctPrefix: 999 },
    });
  const [watchA, watchB, watchC] = await Promise.all(
    [0, 1, 2].map((index) =>
      until(player(index), (state) => state.clutch?.part === "watch"),
    ),
  );
  const pattern = watchA.clutch.shownSequence;
  assert.equal(pattern.length, 3);
  for (const state of [watchB, watchC]) {
    assert.deepEqual(state.clutch.shownSequence, pattern);
    assert.equal(state.clutch.cueAt, watchA.clutch.cueAt);
    assert.equal(state.stageEndsAt, watchA.stageEndsAt);
  }
  assert.equal((await board()).clutch.shownSequence, null);
  assert.equal((await play(0, pattern, identities[0])).status, 409);
  assert.equal(
    (await play(0, ["unknown", ...pattern.slice(1)], identities[0])).status,
    400,
  );
  assert.equal(
    (await play(0, [...pattern, pattern[0]], identities[0])).status,
    400,
  );

  const reproduce = await until(
    player(0),
    (state) => state.clutch?.part === "reproduce",
  );
  assert.equal(reproduce.clutch.shownSequence, null);
  const different = positions.find((position) => position.id !== pattern[1]).id;
  const submissions = await Promise.all([
    play(0, pattern, identities[0]),
    play(0, pattern, identities[0]),
  ]);
  assert.deepEqual(
    submissions.map((response) => response.status).sort(),
    [200, 409],
  );
  assert.equal((await read(identities[0])).clutch.locked, true);
  assert.equal(
    (
      await data(
        await play(0, [pattern[0], different, pattern[2]], identities[1]),
      )
    ).clutch.locked,
    true,
  );
  assert.equal((await board()).clutch.completed, 2);
  assert.equal((await board()).results, null);

  const next = await until(
    player(0),
    (state) => state.clutch?.ordinal === 1 && state.clutch?.part === "watch",
  );
  const nextPattern = next.clutch.shownSequence;
  assert.equal(nextPattern.length, 4);
  assert.equal((await play(0, pattern, identities[2])).status, 409);
  assert.equal((await board()).clutch.shownSequence, null);
  await until(player(2), (state) => state.clutch?.part === "reproduce");
  const miss = positions.find((position) => position.id !== nextPattern[0]).id;
  await data(await play(1, [miss, ...nextPattern.slice(1)], identities[2]));
  await data(await play(1, nextPattern, identities[0]));
  assert.equal((await board()).clutch.completed, 4);

  await waitPast(next);
  assert.equal((await play(1, nextPattern, identities[1])).status, 409);
  const [results, ...players] = await Promise.all([
    board(),
    ...identities.map(read),
  ]);
  assert.equal(results.stage, "results");
  assert.equal(results.clutchTotalPositions, 7);
  assert.deepEqual(
    results.results.map((row) => row.baskets),
    [2, 1, 0],
  );
  assert.deepEqual(
    Object.fromEntries(
      results.results.map((row) => [
        row.displayName,
        [
          row.baskets,
          row.completedAttempts,
          row.clutch.correctPositions,
          row.clutch.perfectSequences,
          row.clutch.attemptedSequences,
        ],
      ]),
    ),
    {
      "Judge One": [1, 7, 7, 2, 2],
      "Judge Two": [0, 1, 1, 0, 1],
      "Judge Three": [2, 2, 0, 0, 1],
    },
  );
  for (const [index, player] of players.entries()) {
    assert.equal(
      player.results.find(({ yours }) => yours).displayName,
      names[index],
    );
    assert.deepEqual(
      player.results.map((row) => ({ ...row, yours: false })),
      results.results,
    );
  }
  const secondPath = `${root}/${second.code}`;
  await data(
    await request(secondPath + "/join", {
      method: "POST",
      cookie: identities[0],
      body: { displayName: names[0] },
    }),
  );
  const restarted = await data(await operatorPost(secondPath + "/start"));
  await waitPast(restarted);
  const fresh = await data(
    await request(secondPath, { cookie: identities[0] }),
  );
  assert.equal(fresh.stage, "bucketBlitz");
  assert.equal(fresh.participant.baskets, 0);
  assert.equal(fresh.participant.completedAttempts, 0);
  assert.equal(fresh.participant.attempt.ordinal, 0);
  assert.notEqual(fresh.participant.attempt.id, firstId);
  assert.equal(
    Date.parse(fresh.stageEndsAt) - Date.parse(fresh.stageStartsAt),
    30000,
  );
  assert.deepEqual((await board()).results, results.results);
});
