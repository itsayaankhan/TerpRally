import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { movingHoopAt } from "../src/competition/bucket-blitz.ts";
import { positions } from "../src/competition/clutch-time.ts";

const base = process.env.TERPRALLY_TEST_URL ?? "http://localhost:3000";
const showcase = process.env.TERPRALLY_SHOWCASE === "1";
const lengths = showcase ? [8] : [5, 7, 9];
const operator = process.env.DEMO_OPERATOR_TOKEN;
assert.ok(operator, "Set DEMO_OPERATOR_TOKEN.");

async function run(count) {
  const skipTakes = process.env.TERPRALLY_NO_TAKES === "1";
  const creativityAvailable = !skipTakes && count >= 3;
  const times = {
    requests: [],
    moderateAndSubmit: [],
    votes: [],
    finalReads: [],
    plays: [],
    shots: [],
  };
  async function call(
    path,
    { cookie, body, auth, status = 200, metric = "requests" } = {},
  ) {
    const start = performance.now();
    const response = await fetch(new URL(path, base), {
      method: body ? "POST" : "GET",
      signal: AbortSignal.timeout(7000),
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(cookie ? { cookie } : {}),
        ...(auth ? { authorization: `Bearer ${operator}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const value = await response.json();
    times[metric].push(performance.now() - start);
    assert.equal(response.status, status, JSON.stringify({ path, value }));
    return { value, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  }
  const created = (
    await call("/api/sessions", {
      auth: true,
      body: { mode: showcase ? "showcase" : "standard" },
      status: 201,
    })
  ).value;
  const root = `/api/sessions/${created.code}`;
  const get = async (cookie) =>
    (await call(cookie ? root : root + "?view=board", { cookie })).value;
  const query = async (predicate, cookie, timeout = 75_000) => {
    const ends = Date.now() + timeout;
    while (Date.now() < ends) {
      const snap = await get(cookie);
      if (predicate(snap)) return snap;
      await wait(360);
    }
    assert.fail("Phase did not arrive.");
  };
  const act = (route, cookie, body, status = 200, metric) =>
    call(root + "/" + route, { cookie, body, status, metric });
  const players = await Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const { cookie } = await call(root);
      if (index === 0) await act("join", cookie, { displayName: "FUCK" }, 422);
      await act("join", cookie, { displayName: `Player ${index + 1}` });
      return cookie;
    }),
  );
  assert.equal(new Set(players).size, count);
  assert.equal((await get()).participantCount, count);
  const startRequestAt = performance.now();
  const opened = (await call(root + "/start", { auth: true, body: {} })).value;
  const opening = Date.parse(opened.stageEndsAt);
  await wait(Math.max(0, opening - Date.now() + 250));
  const bucket = await get();
  const hoop = bucket.bucket.continuousHoop;
  await act("take", players[0], { text: "A turtle in a hat" }, 409);
  const bursts = showcase ? 5 : 12;
  for (let burst = 0; burst < bursts; burst++) {
    await wait(Math.max(0, opening + 450 + 4400 * burst - Date.now()));
    await Promise.all(
      players.flatMap((cookie, index) =>
        [0, 1].map(() => {
          const releasedAtMs = Date.now();
          const target = movingHoopAt(
            hoop,
            releasedAtMs - opening + (hoop.motion?.flightMs ?? 0),
            Date.parse(bucket.stageEndsAt) - opening,
          );
          const dx = index === 0 ? (target.x - 0.5) / 0.8 : 0;
          const dy = index === 0 ? (target.depth - 0.05) / 1.375 : 0.2;
          const power = Math.hypot(dx, dy);
          return act(
            "shot",
            cookie,
            {
              shotId: randomUUID(),
              releasedAtMs,
              directionX: dx / power,
              directionY: dy / power,
              power,
            },
            200,
            "shots",
          );
        }),
      ),
    );
  }
  assert.equal((await get()).bucket.completedAttempts, bursts * 2 * count);
  for (const [ordinal, length] of lengths.entries()) {
    const watch = await query(
      (state) =>
        state.clutch?.part === "watch" && state.clutch.ordinal === ordinal,
      players[0],
      20_000,
    );
    const sequence = watch.clutch.shownSequence;
    assert.equal(sequence.length, length);
    await act("play", players[0], { ordinal, positions: sequence }, 409);
    const execute = await query(
      (state) =>
        state.clutch?.part === "reproduce" && state.clutch.ordinal === ordinal,
      players[0],
      12_000,
    );
    assert.equal(execute.clutch.shownSequence, null);
    await Promise.all(
      players.map((cookie, index) =>
        act(
          "play",
          cookie,
          {
            ordinal,
            positions:
              index === 0
                ? sequence
                : [
                    positions.find((point) => point.id !== sequence[0]).id,
                    ...sequence.slice(1),
                  ],
          },
          200,
          "plays",
        ),
      ),
    );
  }
  const live = await query((state) => state.stage === "takesSubmit");
  await act("take", players[0], { text: " " }, 400);
  await act("take", players[0], { text: "a".repeat(121) }, 400);
  await act("take", players[0], { text: "f.u.c.k" }, 422, "moderateAndSubmit");
  const responses = (skipTakes ? [] : players).map(
    (_, index) => `A turtle who has ${index + 1} tiny hats.`,
  );
  await Promise.all(
    responses.map((text, index) =>
      act("take", players[index], { text }, 200, "moderateAndSubmit"),
    ),
  );
  if (!skipTakes) await act("take", players[0], { text: "Another take" }, 409);
  assert.equal((await get()).takes.responses, responses.length);
  const review = (await call(root + "?view=operator", { auth: true })).value
    .takes.moderation;
  assert.equal(review.rejected, 1);
  assert.equal(review.entries.length, responses.length);
  assert.ok(!JSON.stringify(await get()).includes(responses[0]));
  if (review.entries.length)
    await call(root + "/hide", {
      body: { id: review.entries[0].id },
      status: 401,
    });
  await wait(Math.max(0, Date.parse(live.stageEndsAt) - Date.now() + 150));
  await act("take", players[0], { text: "Past the deadline" }, 409);
  const assigned = await Promise.all(
    players.map((cookie) =>
      query((state) => state.stage === "takesVote", cookie),
    ),
  );
  const perVoter = !creativityAvailable
    ? 0
    : count === 3
      ? 1
      : count === 4 || showcase
        ? 3
        : 5;
  assert.equal(assigned[0].takes.assigned, count * perVoter);
  const exposures = Array(count).fill(0);
  await Promise.all(
    players.map(async (cookie, index) => {
      let snapshot = assigned[index];
      const seen = new Set();
      const pairs = new Set();
      for (let match = 0; match < perVoter; match++) {
        const { id, left, right } = snapshot.takes.matchup;
        assert.deepEqual(Object.keys(snapshot.takes.matchup).sort(), [
          "id",
          "left",
          "right",
        ]);
        assert.ok(
          left !== responses[index] &&
            right !== responses[index] &&
            left !== right,
        );
        assert.ok(!seen.has(id));
        seen.add(id);
        const pair = JSON.stringify([left, right].sort());
        assert.ok(!pairs.has(pair));
        pairs.add(pair);
        exposures[responses.indexOf(left)]++;
        exposures[responses.indexOf(right)]++;
        if (match === 0) assert.equal((await get(cookie)).takes.matchup.id, id);
        const side = right === responses[0] ? "right" : "left";
        await act("vote", cookie, { id, side }, 200, "votes");
        if (match === 0 && index === 0)
          await act("vote", cookie, { id, side }, 409, "votes");
        snapshot = await get(cookie);
      }
      assert.equal(snapshot.takes.matchup, null);
    }),
  );
  assert.ok(Math.max(...exposures) - Math.min(...exposures) <= 2);
  const voting = await get();
  assert.equal(voting.takes.votes, perVoter * count);
  assert.equal(voting.takes.matchup, null);
  assert.ok(!JSON.stringify(voting).includes(responses[0]));
  await wait(
    Math.max(
      0,
      Date.parse(voting.stageEndsAt) - Date.now() + (showcase ? 2150 : 3150),
    ),
  );
  const finalizeStart = performance.now();
  const preparation = await Promise.all([...players, undefined].map(get));
  const finalizationMs = Math.round(performance.now() - finalizeStart);
  const reveal = preparation[0];
  assert.ok(
    preparation.every(
      (state) =>
        state.stage === "reveal" &&
        state.results === null &&
        state.championship.winner === null &&
        state.championship.rewardReference === null,
    ),
  );
  const revealMs = Date.parse(reveal.championship.revealAt) - (opening - 5000);
  if (showcase) assert.equal(revealMs, 106_000);
  await wait(
    Math.max(0, Date.parse(reveal.championship.revealAt) - Date.now()),
  );
  const firstPublic = await query((state) => state.stage === "results");
  const observedResultsMs = Math.round(performance.now() - startRequestAt);
  assert.equal(firstPublic.championship.winner, "Player 1");
  const requestsStart = performance.now();
  const results = await Promise.all(
    players.map((cookie) =>
      call(root, { cookie, metric: "finalReads" }).then(
        (response) => response.value,
      ),
    ),
  );
  const finalizationBurstMs = Math.round(performance.now() - requestsStart);
  assert.ok(
    results.every(
      (result) =>
        result.championship.winner === "Player 1" &&
        result.championship.creativeScored === creativityAvailable &&
        result.results[0].clutch.correctPositions ===
          lengths.reduce((sum, length) => sum + length, 0),
    ),
  );
  assert.ok(results[0].championship.rewardReference);
  assert.ok(
    results
      .slice(1)
      .every((result) => result.championship.rewardReference === null),
  );
  if (creativityAvailable)
    assert.ok(
      results[0].results.every(
        (row) =>
          row.rank &&
          row.creativePerformance >= 0 &&
          row.creativePerformance <= 1,
      ),
    );
  const stadium = await get();
  assert.equal(stadium.championship.rewardReference, null);
  await act("distribute", players[0], {}, 401);
  await call(root + "/distribute", { auth: true, body: {} });
  const firstDistribution = (await get(players[0])).championship.distributedAt;
  await call(root + "/distribute", { auth: true, body: {} });
  assert.ok(firstDistribution);
  assert.equal(
    (await get(players[0])).championship.distributedAt,
    firstDistribution,
  );
  assert.deepEqual((await get()).results, stadium.results);
  const metrics = Object.fromEntries(
    Object.entries(times).map(([key, raw]) => {
      const ordered = raw.sort((a, b) => a - b);
      if (!ordered.length) return [key, null];
      return [
        key,
        {
          median: Math.round(ordered[Math.ceil(ordered.length * 0.5) - 1]),
          p95: Math.round(ordered[Math.ceil(ordered.length * 0.95) - 1]),
          max: Math.round(ordered.at(-1)),
        },
      ];
    }),
  );
  console.log(
    JSON.stringify({
      count,
      registered: players.length,
      submissions: responses.length,
      acceptedPlays: lengths.length * count,
      acceptedShots: 2 * bursts * count,
      votes: voting.takes.votes,
      exposures: [Math.min(...exposures), Math.max(...exposures)],
      completedExposures: exposures.reduce((a, b) => a + b, 0),
      finalizationMs,
      finalizationBurstMs,
      revealMs,
      observedResultsMs,
      unexpected: 0,
      metrics,
    }),
  );
}

const counts = (
  process.argv.slice(2).length ? process.argv.slice(2) : [3, 4, 30]
).map(Number);
assert.ok(
  counts.every((count) => Number.isInteger(count) && count >= 1 && count <= 60),
);
if (process.env.TERPRALLY_SEQUENTIAL) {
  for (const count of counts) await run(count);
} else {
  await Promise.all(counts.map(run));
}
