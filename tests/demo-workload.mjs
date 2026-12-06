import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { movingHoopAt } from "../src/competition/bucket-blitz.ts";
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
    const shooters = count === 1 ? identities : identities.slice(0, -1);
    const hoop = round[0].bucket.continuousHoop;
    const bucketEnd = Date.parse(round[0].stageEndsAt);
    const payload = (center) => {
      const releasedAtMs = Date.now();
      const target = movingHoopAt(
        hoop,
        releasedAtMs - begins + (hoop.motion?.flightMs ?? 0),
        bucketEnd - begins,
      );
      const dx = center ? (target.x - 0.5) / 0.8 : 0;
      const dy = center ? (target.depth - 0.05) / 1.375 : 0.2;
      const power = Math.hypot(dx, dy);
      return {
        shotId: randomUUID(),
        releasedAtMs,
        directionX: dx / power,
        directionY: dy / power,
        power,
      };
    };
    const initial = payload(true);
    const two = await Promise.all([
      shoot(identities[0], initial),
      shoot(identities[0], initial),
    ]);
    assert.ok(
      two.every(
        ({ value }) => value.made && value.baskets === 1 && value.shots === 1,
      ),
    );
    await shoot(identities[0], { ...initial, power: 0.25 }, 409);
    const bursts = Number(process.env.TERPRALLY_SHOT_BURSTS ?? 10);
    assert.ok(Number.isInteger(bursts) && bursts >= 2 && bursts <= 30);
    for (let burst = 0; burst < bursts; burst++) {
      const firesAt =
        burst === bursts - 1
          ? bucketEnd - 550
          : begins +
            1200 +
            ((bucketEnd - begins - 1750) * burst) / (bursts - 1);
      await delay(Math.max(0, firesAt - Date.now()));
      await Promise.all(
        shooters.flatMap((cookie, index) =>
          [0, 1].map((shot) =>
            shoot(
              cookie,
              payload(index === 0 || (index > 1 && (burst + shot) % 2 === 0)),
            ),
          ),
        ),
      );
    }
    await delay(Math.max(0, bucketEnd - Date.now() + 120));
    await shoot(identities[0], payload(true), 409);
    assert.equal(
      (await shoot(identities[0], initial)).value.shotId,
      initial.shotId,
    );
    const acceptedShots = 1 + bursts * 2 * shooters.length;
    const transition = await read();
    assert.equal(transition.stage, "transition");
    assert.equal(transition.bucket.completedAttempts, acceptedShots);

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
      shooters.map((cookie, index) =>
        play(cookie, 0, index ? wrong : sequence),
      ),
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
      shooters.map((cookie, index) =>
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
    if (count > 1) await play(identities.at(-1), 1, next, 409);
    await play(identities[0], 1, next);
    const beforeReveal = await read(identities[0]);
    assert.equal(beforeReveal.stage, "reveal");
    assert.equal(beforeReveal.results, null);
    assert.equal(beforeReveal.championship.rewardReference, null);
    await delay(
      Math.max(
        0,
        Date.parse(beforeReveal.championship.revealAt) - Date.now() + 125,
      ),
    );
    const finalizeStart = performance.now();
    const final = await Promise.all([...identities, undefined].map(read));
    const finalizationBurstMs = Math.round(performance.now() - finalizeStart);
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
    assert.equal(board.results[0].baskets, 1 + bursts * 2);
    if (count > 2)
      assert.equal(
        board.results.find((row) => row.displayName === "Player 2").baskets,
        0,
      );
    assert.deepEqual(
      board.results.slice(0, shooters.length).map((row) => row.rank),
      Array.from({ length: shooters.length }, (_, index) => index + 1),
    );
    if (count > 1) assert.equal(board.results.at(-1).rank, undefined);
    if (count > 1)
      assert.equal(board.results.at(-1).clutch.attemptedSequences, 0);
    assert.ok(
      board.results
        .slice(0, shooters.length)
        .every(
          (row) =>
            row.completedAttempts === bursts * 2 + (row.rank === 1 ? 1 : 0) &&
            row.clutch.attemptedSequences === 2,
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
      acceptedShots,
      acceptedPlays: 2 * shooters.length,
      finalizationBurstMs,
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
