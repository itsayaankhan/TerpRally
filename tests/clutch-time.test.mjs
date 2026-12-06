import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clutchRound,
  clutchPhase,
  clutchWindow,
  correctPrefix,
  isReproduction,
  positions,
} from "../src/competition/clutch-time.ts";
import { bucketRound } from "../src/competition/game-plan.ts";
import { gamePhase } from "../src/competition/timeline.ts";

test("frozen sequence generation uses nine positions, valid difficulty and no adjacent duplicates", () => {
  for (const [standard, lengths, seconds] of [
    [false, [3, 4], 34],
    [true, [4, 5, 6], 60],
  ]) {
    const round = clutchRound(standard, () => 0);
    assert.equal(round.seconds, seconds);
    assert.deepEqual(
      round.sequences.map((sequence) => sequence.length),
      lengths,
    );
    assert.equal(positions.length, 9);
    for (const sequence of round.sequences) {
      assert.equal(isReproduction(sequence, sequence.length), true);
      assert.ok(
        sequence.every(
          (position, index) => index === 0 || position !== sequence[index - 1],
        ),
      );
    }
  }
});

test("scoring only credits the correct prefix and rejects invalid position sets", () => {
  const expected = positions.slice(0, 5).map((position) => position.id);
  assert.equal(correctPrefix(expected, expected), 5);
  assert.equal(
    correctPrefix(expected, [
      ...expected.slice(0, 3),
      expected[4],
      expected[3],
    ]),
    3,
  );
  assert.equal(correctPrefix(expected, []), 0);
  assert.equal(isReproduction(expected.slice(0, 3), 5), false);
  assert.equal(isReproduction([...expected.slice(0, 4), "nowhere"], 5), false);
});

test("round and sequence transitions are half-open and clock-driven", () => {
  const start = 10_000;
  const memory = clutchRound(false, () => 0);
  const plan = [
    bucketRound("accelerated"),
    { game: "transition", seconds: 5 },
    memory,
  ];
  assert.equal(gamePhase(start, 9999, plan).stage, "lobby");
  assert.equal(gamePhase(start, 39999, plan).stage, "bucketBlitz");
  assert.equal(gamePhase(start, 40000, plan).stage, "transition");
  assert.equal(gamePhase(start, 44999, plan).stage, "transition");
  assert.equal(gamePhase(start, 45000, plan).stage, "clutchTime");
  assert.equal(gamePhase(start, 79000, plan).stage, "results");
  const window = clutchWindow(memory, 45000, 0);
  for (const [at, part] of [
    [window.watchAt - 1, "prepare"],
    [window.watchAt, "watch"],
    [window.settleAt, "ready"],
    [window.reproduceAt, "reproduce"],
  ])
    assert.equal(clutchPhase(memory, 45000, at).part, part);
  assert.equal(clutchPhase(memory, 45000, window.endsAt).ordinal, 1);
  assert.equal(clutchPhase(memory, 45000, 79000), null);
});

test("the demo playbook advances from four passes to six with time to reproduce", () => {
  const demo = clutchRound(false, () => 0, true);
  assert.deepEqual(
    demo.sequences.map((sequence) => sequence.length),
    [4, 6],
  );
  assert.equal(demo.seconds, 34);
  const finalWindow = clutchWindow(demo, 0, 1);
  assert.ok(finalWindow.endsAt - finalWindow.reproduceAt > 8000);
});
