import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

const base = process.env.TERPRALLY_TEST_URL ?? "http://localhost:3000";
const operator = process.env.DEMO_OPERATOR_TOKEN;
const root = "/api/sessions";

function request(path, { body, cookie, token, method = "GET" } = {}) {
  return fetch(new URL(root + path, base), {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function post(path, body, cookie, token) {
  return request(path, { method: "POST", body, cookie, token });
}

async function data(response, status = 200) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

function waitPast(state) {
  return setTimeout(
    Date.parse(state.stageEndsAt) - Date.parse(state.serverNow) + 150,
  );
}

test("three independent identities share a complete competition and persistent results", async () => {
  assert.ok(operator, "Set DEMO_OPERATOR_TOKEN for the app and test process.");
  assert.equal((await post("", {})).status, 401);
  assert.equal((await post("", {}, undefined, "invalid")).status, 401);
  assert.equal(
    (await post("", { triviaSeconds: 3 }, undefined, operator)).status,
    400,
  );

  const create = async () =>
    data(await post("", { triviaSeconds: 10 }, undefined, operator), 201);
  const first = await create();
  const path = `/${first.code}`;
  const read = async (cookie) => data(await request(path, { cookie }));
  const board = async (cookie) =>
    data(await request(path + "?view=board", { cookie }));

  assert.equal(first.joinPath, `/play${path}`);
  assert.equal(first.boardPath, `/board${path}`);
  assert.equal((await post(path + "/start", {})).status, 401);
  assert.equal(
    (await post(path + "/join", { displayName: "No identity" })).status,
    400,
  );

  const names = ["Judge One", "Judge Two", "Judge Three"];
  const cookies = await Promise.all(
    names.map(async () => {
      const response = await request(path);
      const cookie = response.headers.get("set-cookie");
      assert.match(cookie, /HttpOnly/i);
      assert.match(cookie, /SameSite=lax/i);
      assert.match(response.headers.get("cache-control"), /no-store/i);
      const lobby = await data(response);
      assert.equal(lobby.participantCount, 0);
      assert.equal(lobby.question, null);
      assert.equal(lobby.results, null);
      return cookie.split(";")[0];
    }),
  );
  assert.equal(new Set(cookies).size, 3);
  const join = (displayName, cookie) =>
    post(path + "/join", { displayName }, cookie);
  assert.equal((await join(" ", cookies[0])).status, 400);
  await Promise.all(
    names.map(async (name, index) => data(await join(name, cookies[index]))),
  );
  await data(await join("New Name", cookies[0]));
  for (const [index, cookie] of cookies.entries()) {
    const lobby = await read(cookie);
    assert.equal(lobby.participantCount, 3);
    assert.equal(lobby.participant.displayName, names[index]);
  }
  assert.equal((await board(cookies[0])).participant, null);

  const answer = (choiceIndex, cookie) =>
    post(path + "/answer", { choiceIndex }, cookie);
  assert.equal((await answer(0, cookies[0])).status, 409);
  const start = async () =>
    data(await post(path + "/start", {}, undefined, operator));
  const scheduled = await start();
  assert.equal(scheduled.stage, "lobby");
  assert.equal(scheduled.question, null);
  assert.equal((await start()).stageEndsAt, scheduled.stageEndsAt);
  await waitPast(scheduled);

  const live = await Promise.all(cookies.map(read));
  const [example] = live;
  assert.equal(example.stage, "trivia");
  for (const snapshot of [...live, await board()]) {
    assert.equal(snapshot.stageEndsAt, example.stageEndsAt);
    assert.deepEqual(snapshot.question, example.question);
    assert.equal("correctIndex" in snapshot.question, false);
    assert.equal(snapshot.results, null);
  }

  const visitor = (await request(path)).headers.get("set-cookie").split(";")[0];
  assert.equal((await join("Late entrant", visitor)).status, 409);
  assert.equal((await answer(0, visitor)).status, 403);
  assert.equal((await answer(99, cookies[0])).status, 400);
  const simultaneous = await Promise.all([
    answer(0, cookies[0]),
    answer(0, cookies[0]),
  ]);
  assert.deepEqual(simultaneous.map(({ status }) => status).sort(), [200, 409]);
  await Promise.all(
    cookies.slice(1).map(async (cookie) => data(await answer(1, cookie))),
  );
  assert.equal((await read(cookies[0])).participant.choiceIndex, 0);
  assert.equal((await read(cookies[1])).participant.choiceIndex, 1);
  assert.equal((await read(cookies[2])).results, null);

  await waitPast(example);
  const [results, ...players] = await Promise.all([
    board(),
    ...cookies.map(read),
  ]);
  assert.equal(results.stage, "results");
  assert.equal(results.question.correctIndex, 0);
  assert.deepEqual(
    results.results.map(({ score, placement }) => [score, placement]),
    [
      [80, 1],
      [0, 2],
      [0, 2],
    ],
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
  assert.equal((await answer(0, cookies[2])).status, 409);

  const second = await create();
  assert.notEqual(second.code, first.code);
  assert.notEqual(second.id, first.id);
  const fresh = await data(
    await request(`/${second.code}`, { cookie: cookies[0] }),
  );
  assert.equal(fresh.participantCount, 0);
  assert.equal(fresh.participant, null);
  assert.equal(fresh.results, null);
  assert.deepEqual((await board()).results, results.results);
});
