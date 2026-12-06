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
