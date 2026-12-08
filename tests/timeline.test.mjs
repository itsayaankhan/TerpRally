import assert from "node:assert/strict";
import { test } from "node:test";
import { getPhaseOne } from "../src/competition/timeline.ts";
import { placements } from "../src/competition/results.ts";

test("trivia opens at the shared start and closes exactly at the deadline", () => {
  const start = Date.parse("2027-01-01T00:00:00Z");
  assert.deepEqual(getPhaseOne(null, start, 20), {
    stage: "lobby",
    stageEndsAt: null,
  });
  assert.deepEqual(getPhaseOne(start, start - 1, 20), {
    stage: "lobby",
    stageEndsAt: new Date(start).toISOString(),
  });
  assert.deepEqual(getPhaseOne(start, start, 20), {
    stage: "trivia",
    stageEndsAt: new Date(start + 20_000).toISOString(),
  });
  assert.equal(getPhaseOne(start, start + 19_999, 20).stage, "trivia");
  assert.deepEqual(getPhaseOne(start, start + 20_000, 20), {
    stage: "results",
    stageEndsAt: null,
  });
});

test("equal scores share their place and no positions are fabricated", () => {
  const rows = placements([
    { displayName: "C", score: 0 },
    { displayName: "B", score: 80 },
    { displayName: "A", score: 80 },
  ]);
  assert.deepEqual(
    rows.map(({ displayName, placement, tied }) => [
      displayName,
      placement,
      tied,
    ]),
    [
      ["A", 1, true],
      ["B", 1, true],
      ["C", 3, false],
    ],
  );
  assert.deepEqual(placements([]), []);
});

test("new Full Rally moves from Clutch Time through Terp Takes and settles at 226 seconds after Start", async () => {
  const { gamePhase } = await import("../src/competition/timeline.ts");
  const { rallyPlan } = await import("../src/competition/game-plan.ts");
  const plan = rallyPlan("standard", () => 0, "Prompt");
  assert.deepEqual(
    plan.map(({ game }) => game),
    [
      "bucketBlitz",
      "transition",
      "clutchTime",
      "transition",
      "takesIntro",
      "takesSubmit",
      "takesVote",
      "takesOutro",
    ],
  );
  assert.equal(
    plan.reduce((sum, phase) => sum + phase.seconds, 0),
    221,
  );

  for (const [at, stage] of [
    [4999, "lobby"],
    [5000, "bucketBlitz"],
    [65000, "transition"],
    [68000, "clutchTime"],
    [115999, "clutchTime"],
    [116000, "transition"],
    [118000, "takesIntro"],
    [123000, "takesSubmit"],
    [168000, "takesVote"],
    [223000, "takesOutro"],
    [226000, "results"],
  ])
    assert.equal(gamePhase(5000, at, plan).stage, stage);
});

test("Showcase freezes one eight-position play, three comparisons and a 106-second schedule", async () => {
  const { gamePhase } = await import("../src/competition/timeline.ts");
  const { rallyPlan } = await import("../src/competition/game-plan.ts");
  const { isClutchRound } = await import("../src/competition/clutch-time.ts");
  const plan = JSON.parse(
    JSON.stringify(rallyPlan("showcase", () => 0, "Prompt")),
  );
  const timeline = [
    [0, "lobby"],
    [5, "bucketBlitz"],
    [28, "transition"],
    [30, "clutchTime"],
    [45, "transition"],
    [47, "takesIntro"],
    [50, "takesSubmit"],
    [75, "takesVote"],
    [100, "takesOutro"],
    [102, "results"],
  ];
  for (const [index, [seconds, stage]] of timeline.entries()) {
    const now = seconds * 1000;
    const next = timeline[index + 1];
    const phase = gamePhase(5000, now, plan);
    assert.equal(phase.stage, stage);
    if (next) {
      assert.equal(Date.parse(phase.stageEndsAt), next[0] * 1000);
      assert.equal(gamePhase(5000, next[0] * 1000 - 1, plan).stage, stage);
    }
  }
  assert.equal(102 + plan[0].revealSeconds, 106);
  const memory = plan.find(({ game }) => game === "clutchTime");
  assert.ok(isClutchRound(memory));
  assert.deepEqual(
    memory.sequences.map((sequence) => sequence.length),
    [8],
  );
  assert.equal(plan.find(({ game }) => game === "takesVote").maxComparisons, 3);
});
