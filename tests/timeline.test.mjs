import assert from "node:assert/strict";
import { test } from "node:test";
import { getPhase } from "../src/competition/timeline.ts";

test("standard schedule uses half-open deadlines and survives skipped phases", () => {
  const start = Date.parse("2027-01-01T00:00:00Z");
  assert.deepEqual(getPhase(null, start, "standard"), {
    stage: "lobby",
    stageEndsAt: null,
  });
  for (const [offset, stage] of [
    [-1, "lobby"],
    [0, "trivia"],
    [89_999, "trivia"],
    [90_000, "creativeSubmission"],
    [150_000, "creativeVoting"],
    [240_000, "player"],
    [330_000, "tiebreaker"],
    [350_000, "results"],
  ]) {
    assert.equal(getPhase(start, start + offset, "standard").stage, stage);
  }
});

test("accelerated mode shares the same phase sequence and finishes after 104 seconds", () => {
  assert.equal(getPhase(0, 103_999, "accelerated").stage, "tiebreaker");
  assert.equal(getPhase(0, 104_000, "accelerated").stage, "results");
});
