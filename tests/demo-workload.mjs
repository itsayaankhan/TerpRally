import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { positions } from "../src/competition/clutch-time.ts";

const base = process.env.TERPRALLY_TEST_URL ?? "http://localhost:3000";
const operator = process.env.DEMO_OPERATOR_TOKEN;

function percentile(samples, fraction) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(fraction * sorted.length) - 1]);
}

export async function runDemo(count) {
  assert.ok(operator, "Set DEMO_OPERATOR_TOKEN in the app and test process.");
  const durations = { state: [], shot: [], play: [], registration: [] };
  let unexpected = 0;
  let failed = 0;
  let placed;
  async function call(
    path,
    { method = "GET", body, cookie, auth, status = 200, metric = "state" } = {},
  ) {
    const before = performance.now();
    try {
      const response = await fetch(new URL(path, base), {
        method,
        signal: AbortSignal.timeout(5000),
        headers: {
          ...(body ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}),
          ...(auth ? { authorization: `Bearer ${operator}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const value = await response.json();
      if (response.status !== status) {
        unexpected++;
        assert.fail(
          `${method} ${path} expected ${status}, received ${response.status} ${value.error ?? ""}`,
        );
      }
      return { value, headers: response.headers };
    } finally {
      durations[metric].push(performance.now() - before);
    }
  }
  const create = () =>
    call("/api/sessions", {
      method: "POST",
      body: { eventTitle: "Local workload test" },
      auth: true,
      status: 201,
    });
  const { value: created } = await create();
  const root = `/api/sessions/${created.code}`;
  const read = async (cookie) =>
    (await call(cookie ? root : root + "?view=board", { cookie })).value;
  const identities = await Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const { headers } = await call(root, { metric: "registration" });
      const setCookie = headers.get("set-cookie");
      assert.match(setCookie, /HttpOnly/);
      const cookie = setCookie.split(";")[0];
      await call(root + "/join", {
        method: "POST",
        body: { displayName: `Player ${index + 1}` },
        cookie,
        metric: "registration",
      });
      return cookie;
    }),
  );
  assert.equal(new Set(identities).size, count);
  assert.equal((await read()).participantCount, count);
  await call(root + "/start", { method: "POST", status: 401 });
  await call(root + "?view=operator", { status: 401 });
  const { value: opening } = await call(root + "/start", {
    method: "POST",
    auth: true,
  });
  const startRequested = Date.parse(opening.serverNow);
  const begins = Date.parse(opening.stageEndsAt);
  let stop = false;
  const poll = (async () => {
    while (!stop) {
      await Promise.all(
        [...identities, undefined].map((cookie) =>
          read(cookie).catch(() => {
            failed++;
          }),
        ),
      );
      await delay(900);
    }
  })();
  const waitUntil = async (predicate, cookie) => {
    const expires = Date.now() + 18_000;
    while (Date.now() < expires) {
      const state = await read(cookie);
      if (predicate(state)) return state;
      await delay(125);
    }
    assert.fail("Expected synchronized phase did not arrive.");
  };
  const shoot = (cookie, body, status = 200) =>
    call(root + "/shot", {
      method: "POST",
      body,
      cookie,
      status,
      metric: "shot",
    });
  const play = (cookie, ordinal, sequence, status = 200) =>
    call(root + "/play", {
      method: "POST",
      body: { ordinal, positions: sequence },
      cookie,
      status,
      metric: "play",
    });
  try {
    await delay(Math.max(0, begins - Date.now()));
    const round = await Promise.all(
      identities.map((cookie) =>
        waitUntil((state) => state.stage === "bucketBlitz", cookie),
      ),
    );
    const phasePropagationMs = Math.max(
      ...round.map((state) => Date.parse(state.serverNow) - begins),
    );
    assert.ok(
      round.every((state) => state.stageEndsAt === round[0].stageEndsAt),
    );
    const payload = (attempt, center) => {
      const dx = center ? (attempt.hoop.x - 0.5) / 0.8 : 0;
      const dy = center ? (attempt.hoop.depth - 0.05) / 1.375 : 0.2;
      const power = Math.hypot(dx, dy);
      return {
        attemptId: attempt.id,
        ordinal: attempt.ordinal,
        directionX: dx / power,
        directionY: dy / power,
        power,
      };
    };
    await shoot(
      identities[1],
      payload(round[0].participant.attempt, true),
      400,
    );
    const initial = payload(round[0].participant.attempt, true);
    const shots = await Promise.all(
      identities
        .slice(0, -1)
        .map((cookie, index) =>
          shoot(cookie, payload(round[index].participant.attempt, index === 0)),
        ),
    );
    assert.equal(shots[0].value.participant.baskets, 1);
    assert.equal(
      (await shoot(identities[0], initial)).value.participant.completedAttempts,
      1,
    );
    await shoot(identities[0], { ...initial, power: 0.25 }, 409);
    assert.equal((await read(identities[0])).participant.attempt, null);
    assert.equal((await read()).bucket.completedAttempts, count - 1);

    const bucketEnd = Date.parse(round[0].stageEndsAt);
    for (let ordinal = 1; ordinal < 5; ordinal++) {
      const firesAt =
        ordinal === 4 ? bucketEnd - 500 : begins + 5000 * ordinal + 180;
      await delay(Math.max(0, firesAt - Date.now()));
      const current = await Promise.all(identities.slice(0, -1).map(read));
      await Promise.all(
        current.map((state, index) => {
          const attempt = state.participant.attempt;
          assert.equal(attempt.ordinal, ordinal);
          const center =
            index === 0 || (index > 1 && (ordinal + index) % 2 === 0);
          return shoot(identities[index], payload(attempt, center));
        }),
      );
    }
    await delay(Math.max(0, bucketEnd - Date.now() + 75));
    await shoot(
      identities.at(-1),
      payload(round.at(-1).participant.attempt, true),
      409,
    );
    const transition = await read();
    assert.equal(transition.stage, "transition");
    assert.equal(transition.bucket.completedAttempts, 5 * (count - 1));

    const watch = await waitUntil(
      (state) => state.clutch?.part === "watch",
      identities[0],
    );
    const sequence = watch.clutch.shownSequence;
    assert.equal(sequence.length, 5);
    assert.equal((await read()).clutch.shownSequence, null);
    await play(identities[0], 0, sequence, 409);
    const reproduction = await waitUntil(
      (state) => state.clutch?.part === "reproduce",
      identities[0],
    );
    assert.equal(reproduction.clutch.shownSequence, null);
    const wrong = [
      positions.find((position) => position.id !== sequence[0]).id,
      ...sequence.slice(1),
    ];
    await Promise.all(
      identities
        .slice(0, -1)
        .map((cookie, index) => play(cookie, 0, index ? wrong : sequence)),
    );
    await play(identities[0], 0, sequence);
    await play(identities[0], 0, wrong, 409);
    assert.equal((await read(identities[0])).clutch.locked, true);

    const nextWatch = await waitUntil(
      (state) => state.clutch?.part === "watch" && state.clutch.ordinal === 1,
      identities[0],
    );
    const next = nextWatch.clutch.shownSequence;
    assert.equal(next.length, 7);
    const untilEnd = Date.parse(nextWatch.clutch.endsAt);
    await delay(Math.max(0, untilEnd - Date.now() - 600));
    await Promise.all(
      identities
        .slice(0, -1)
        .map((cookie, index) =>
          play(
            cookie,
            1,
            index
              ? next.map((id, j) =>
                  j === 0
                    ? positions.find((position) => position.id !== id).id
                    : id,
                )
              : next,
          ),
        ),
    );
    await delay(Math.max(0, untilEnd - Date.now() + 100));
    await play(identities.at(-1), 1, next, 409);
    await play(identities[0], 1, next);
    const final = await Promise.all([...identities, undefined].map(read));
    const board = final.at(-1);
    const revealMs = Math.max(
      ...final.map((state) => Date.parse(state.serverNow) - startRequested),
    );
    assert.equal(board.stage, "results");
    assert.equal(board.championship.winner, "Player 1");
    assert.equal(board.championship.rewardReference, null);
    assert.ok(final[0].championship.rewardReference);
    assert.ok(
      final
        .slice(1)
        .every((state) => state.championship.rewardReference === null),
    );
    assert.ok(
      final.every(
        (state) => state.championship.winner === board.championship.winner,
      ),
    );
    assert.equal(board.results[0].performance, 1);
    assert.equal(board.results[0].baskets, 5);
    assert.equal(
      board.results.find((row) => row.displayName === "Player 2").baskets,
      0,
    );
    assert.deepEqual(
      board.results.slice(0, count - 1).map((row) => row.rank),
      Array.from({ length: count - 1 }, (_, index) => index + 1),
    );
    assert.equal(board.results.at(-1).rank, undefined);
    assert.equal(board.results.at(-1).clutch.attemptedSequences, 0);
    assert.ok(
      board.results
        .slice(0, -1)
        .every(
          (row) =>
            row.completedAttempts === 5 && row.clutch.attemptedSequences === 2,
        ),
    );
    const operatorResult = (await call(root + "?view=operator", { auth: true }))
      .value;
    assert.equal(
      operatorResult.championship.rewardReference,
      final[0].championship.rewardReference,
    );
    const cancelled = await create();
    await call(`/api/sessions/${cancelled.value.code}`, {
      method: "DELETE",
      auth: true,
    });
    await call(`/api/sessions/${cancelled.value.code}`, { status: 410 });
    assert.deepEqual((await read()).results, board.results);
    placed = {
      players: count,
      registrations: count,
      acceptedShots: 5 * (count - 1),
      acceptedPlays: 2 * (count - 1),
      phasePropagationMs,
      revealMs,
    };
  } finally {
    stop = true;
    await poll;
  }
  assert.equal(failed, 0);
  return {
    ...placed,
    unexpected,
    failed,
    latencyMs: Object.fromEntries(
      Object.entries(durations).map(([key, samples]) => [
        key,
        {
          requests: samples.length,
          median: percentile(samples, 0.5),
          p95: percentile(samples, 0.95),
          max: percentile(samples, 1),
        },
      ]),
    ),
  };
}
