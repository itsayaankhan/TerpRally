import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ballAt,
  ballRadius,
  courtWidth,
  projectCourt,
  rimHeight,
  rimStroke,
  shotPoint,
  evaluateShot,
  gestureShot,
  isShotInput,
} from "../src/competition/bucket-blitz.ts";
import {
  bucketHoop,
  bucketRound,
  demoBucketRound,
  shotSlot,
} from "../src/competition/game-plan.ts";
import { gamePhase } from "../src/competition/timeline.ts";

const round = bucketRound("accelerated");
const hoop = { x: 0.5, y: 0.35, radius: 0.095 };
const straight = { directionX: 0, directionY: 1, power: 0.9 };

test("the animated descending trajectory intersects the same hoop the server scores", () => {
  const shot = evaluateShot(straight, hoop);
  assert.deepEqual(evaluateShot(straight, hoop), shot);
  assert.equal(shot.made, true);
  assert.equal(shot.precision, 1000);
  const atRim = ballAt(shot, shot.hoopTime);
  assert.ok(Math.abs(atRim.y - hoop.y) < 1e-10);
  assert.equal(atRim.x, hoop.x);
  assert.ok(ballAt(shot, shot.hoopTime + 0.01).y > hoop.y);
  assert.ok(shot.duration > shot.hoopTime);
});

test("underpowered and off-center shots miss, with an inclusive rim boundary", () => {
  const weak = evaluateShot({ ...straight, power: 0.3 }, hoop);
  assert.equal(weak.hoopTime, null);
  assert.equal(weak.made, false);
  assert.equal(weak.precision, 0);
  const diagonal = gestureShot(0.22, 0.3);
  assert.ok(diagonal);
  assert.equal(evaluateShot(diagonal, hoop).made, false);
  assert.equal(
    evaluateShot(straight, { ...hoop, x: 0.5 + hoop.radius }).made,
    true,
  );
  assert.equal(
    evaluateShot(straight, { ...hoop, x: 0.501 + hoop.radius }).made,
    false,
  );
  assert.equal(
    evaluateShot(straight, { ...hoop, x: 0.5 + hoop.radius / 2 }).precision,
    500,
  );
});

test("gesture validation rejects non-finite, downward, malformed and out-of-range inputs", () => {
  for (const shot of [
    {},
    { ...straight, power: Infinity },
    { ...straight, power: NaN },
    { ...straight, power: 1.01 },
    { ...straight, power: 0.119 },
    { ...straight, directionX: 0.5 },
    { ...straight, directionY: -1 },
  ])
    assert.equal(isShotInput(shot), false);
  assert.equal(isShotInput({ ...straight, power: 0.12 }), true);
  assert.equal(isShotInput({ ...straight, power: 1 }), true);
  assert.equal(gestureShot(0, 0), null);
  assert.equal(gestureShot(0, -0.5), null);
  assert.deepEqual(gestureShot(0, 0.6), {
    directionX: 0,
    directionY: 1,
    power: 1,
  });
});

test("timing profiles expose equal shared configurations and half-open deadlines", () => {
  const standard = bucketRound("standard");
  assert.deepEqual(bucketRound("accelerated"), bucketRound("accelerated"));
  assert.equal(round.attempts.length, 3);
  assert.equal(round.scoring, "timed");
  assert.deepEqual(bucketHoop(round, 300), round.attempts[0]);
  assert.deepEqual(bucketHoop(round, 301), round.attempts[1]);
  assert.equal(bucketHoop({ ...round, scoring: undefined }, 3), undefined);
  assert.equal(standard.attempts.length, 5);
  assert.equal(round.seconds, 30);
  assert.equal(standard.seconds, 60);
  assert.equal(gamePhase(5000, 4999, [round]).stage, "lobby");
  assert.equal(gamePhase(5000, 5000, [round]).stage, "bucketBlitz");
  assert.equal(
    gamePhase(5000, 34999, [round]).stageEndsAt,
    new Date(35000).toISOString(),
  );
  assert.equal(gamePhase(5000, 35000, [round]).stage, "results");
});

test("new geometry distinguishes short, long, left and right misses", () => {
  const rim = round.attempts[0];
  const play = (x, y) => evaluateShot(gestureShot(x, y), rim);
  assert.equal(play(0, 0.27).made, true);
  assert.equal(play(0.04, 0.27).made, true);
  for (const [x, y] of [
    [0, 0.13],
    [0, 0.45],
    [-0.12, 0.27],
    [0.12, 0.27],
  ]) {
    assert.equal(play(x, y).made, false);
  }
  assert.equal(play(0, 0.27).model, "court");
  assert.deepEqual(play(0, 0.27), play(0, 0.27));
});

test("the demo gives every participant five independent half-open shot windows", () => {
  const demo = demoBucketRound();
  const start = 10000;
  assert.equal(shotSlot(demo, start, start - 1), null);
  for (let ordinal = 0; ordinal < 5; ordinal++) {
    const opening = start + ordinal * 5000;
    assert.equal(shotSlot(demo, start, opening).ordinal, ordinal);
    assert.equal(shotSlot(demo, start, opening + 4999).ordinal, ordinal);
    assert.equal(
      shotSlot(demo, start, opening).endsAt,
      new Date(opening + 5000).toISOString(),
    );
  }
  assert.equal(shotSlot(demo, start, start + 25000), null);
  assert.equal(bucketHoop(demo, 5), undefined);
});

test("new sessions account for ball clearance at the descending rim crossing", () => {
  const rim = demoBucketRound().attempts[4];
  const y = (rim.depth - 0.05) / (2 * 1.375);
  const shoot = (x, depth = y) =>
    evaluateShot(gestureShot((x - 0.5) / 1.6, depth), rim);
  const center = shoot(rim.x);
  assert.equal(center.made, true);
  assert.equal(center.precision, 1000);
  const crossing = shotPoint(center, 1);
  const rimCenter = projectCourt(rim.x, rim.depth, rimHeight);
  assert.ok(Math.abs(crossing.y - rimCenter.y) < 1e-12);
  assert.ok(shotPoint(center, 0.99).y < crossing.y);
  assert.ok(shotPoint(center, 1.01).y > crossing.y);

  const clearance =
    rim.radius - (ballRadius * crossing.scale + rimStroke / 2) / courtWidth;
  assert.equal(shoot(rim.x + clearance).made, true);
  const collision = shoot(rim.x + clearance + 0.003);
  assert.equal(collision.made, false);
  assert.equal(collision.rimContact, true);
  assert.ok(shotPoint(collision, 1.1).x > shotPoint(collision, 1).x);
  assert.equal(shoot(rim.x - clearance - 0.003).made, false);
  assert.equal(shoot(rim.x, y - 0.16).made, false);
  assert.equal(shoot(rim.x, y + 0.13).made, false);
});

test("moving rim collides at the descending crossing and clamps latency correction", async () => {
  const { movingHoopAt, resolveReleaseTime } =
    await import("../src/competition/bucket-blitz.ts");
  const { rallyPlan } = await import("../src/competition/game-plan.ts");
  const rim = rallyPlan("accelerated", () => 0, "Prompt")[0].attempts[0];
  const duration = 25_000;
  const release = 4_000;
  const atRelease = movingHoopAt(rim, release, duration);
  const crossing = movingHoopAt(rim, release + rim.motion.flightMs, duration);
  const dx = (crossing.x - 0.5) / 0.8;
  const dy = (crossing.depth - 0.05) / 1.375;
  const power = Math.hypot(dx, dy);
  const shot = { directionX: dx / power, directionY: dy / power, power };
  assert.equal(evaluateShot(shot, crossing).made, true);
  assert.equal(evaluateShot(shot, crossing).precision, 1000);
  assert.ok(evaluateShot(shot, atRelease).precision < 1000);
  assert.equal(resolveReleaseTime(1800, 2000, 1000), 1800);
  assert.equal(resolveReleaseTime(1000, 2000, 1000), 1800);
  assert.equal(resolveReleaseTime(2500, 2000, 1000), 2000);
  assert.equal(resolveReleaseTime(1000, 1050, 1025), 1025);
  const range = Array.from(
    { length: 250 },
    (_, i) => movingHoopAt(rim, i * 100, duration).x,
  );
  assert.ok(Math.min(...range) < 0.36);
  assert.ok(Math.max(...range) > 0.64);
  assert.ok(range.every((x) => x >= 0.355 && x <= 0.645));
});
