export interface Hoop {
  x: number;
  y: number;
  radius: number;
  /** Omitted on preserved Stage 1 sessions. */
  depth?: number;
  ballClearance?: true;
  motion?: {
    travel: number;
    frequency: number;
    acceleration: number;
    flightMs: number;
  };
}

export interface ShotInput {
  directionX: number;
  directionY: number;
  power: number;
}

export const courtWidth = 400;
export const courtHeight = 490;
export const ballRadius = 20;
export const rimStroke = 5;
export const ballStart = { x: 0.5, y: 0.87 };
const gravity = 2;
const floor = 0.94;

export function movingHoopAt(
  hoop: Hoop,
  elapsedMs: number,
  durationMs: number,
): Hoop {
  if (!hoop.motion) return hoop;
  const t = Math.max(0, Math.min(elapsedMs, durationMs)) / 1000;
  const duration = durationMs / 1000;
  const { travel, frequency, acceleration } = hoop.motion;
  const phase =
    2 * Math.PI * (frequency * t + (acceleration * t * t) / (2 * duration));
  const ramp = Math.min(1, t / 2);
  return { ...hoop, x: hoop.x + travel * ramp * Math.sin(phase) };
}

export function resolveReleaseTime(
  requested: number,
  received: number,
  starts: number,
) {
  return Math.max(
    starts,
    Math.min(received, Math.max(received - 200, requested)),
  );
}

export function isShotInput(
  value: Record<string, unknown>,
): value is Record<string, unknown> & ShotInput {
  const { directionX, directionY, power } = value;
  return (
    typeof directionX === "number" &&
    typeof directionY === "number" &&
    typeof power === "number" &&
    Number.isFinite(directionX) &&
    Number.isFinite(directionY) &&
    Number.isFinite(power) &&
    directionY >= 0.05 &&
    Math.abs(Math.hypot(directionX, directionY) - 1) <= 0.00001 &&
    power >= 0.12 &&
    power <= 1
  );
}

export function gestureShot(
  dx: number,
  dy: number,
  legacy = false,
): ShotInput | null {
  const distance = Math.hypot(dx, dy);
  const candidate = {
    directionX: dx / distance,
    directionY: dy / distance,
    power: Math.min(1, distance / (legacy ? 0.42 : 0.5)),
  };
  return isShotInput(candidate) ? candidate : null;
}

export function evaluateShot(shot: ShotInput, hoop: Hoop) {
  if (hoop.depth !== undefined) {
    // Horizontal drag aims across the court. Upward drag sets travel distance.
    const targetX = ballStart.x + 0.8 * shot.power * shot.directionX;
    const targetDepth = 0.05 + 1.375 * shot.power * shot.directionY;
    const centerDistance = Math.hypot(
      targetX - hoop.x,
      (targetDepth - hoop.depth) / 1.75,
    );
    const radius = hoop.ballClearance
      ? (ballRadius * projectCourt(targetX, targetDepth, rimHeight).scale +
          rimStroke / 2) /
        courtWidth
      : 0;
    const distance = centerDistance / (hoop.radius - radius);
    const made = distance <= 1 + 1e-12;
    const rimContact =
      !made &&
      hoop.ballClearance === true &&
      centerDistance <= hoop.radius + radius;

    return {
      model: "court" as const,
      targetX,
      targetDepth,
      rimContact,
      rimX: hoop.x,
      made,
      precision: made ? Math.round(1000 * Math.max(0, 1 - distance)) : 0,
      hoopTime: 1,
      duration: made ? 1.2 : rimContact ? 1.42 : 1.31,
    };
  }
  const vx = 0.68 * shot.power * shot.directionX;
  const vy = 2.05 * shot.power * shot.directionY;
  const crossing = vy * vy - 2 * gravity * (ballStart.y - hoop.y);
  const hoopTime = crossing > 0 ? (vy + Math.sqrt(crossing)) / gravity : null;
  const distance =
    hoopTime === null
      ? Infinity
      : Math.abs(ballStart.x + vx * hoopTime - hoop.x);
  const made = distance <= hoop.radius + Number.EPSILON;
  const precision = made
    ? Math.round(1000 * Math.max(0, 1 - distance / hoop.radius))
    : 0;
  const duration =
    (vy + Math.sqrt(vy * vy + 2 * gravity * (floor - ballStart.y))) / gravity;
  return {
    model: "legacy" as const,
    vx,
    vy,
    duration,
    hoopTime,
    made,
    precision,
  };
}

export function ballAt(trajectory: { vx: number; vy: number }, time: number) {
  return {
    x: ballStart.x + trajectory.vx * time,
    y: ballStart.y - trajectory.vy * time + (gravity * time * time) / 2,
  };
}

export const rimHeight = 0.34;

export function projectCourt(x: number, depth: number, height: number) {
  const scale = 1 - 0.46 * Math.min(1.4, depth);
  const groundY = 0.958 - 0.455 * depth;
  return { x, y: groundY - height * scale * 0.72, groundY, scale };
}

export function shotPoint(
  trajectory: ReturnType<typeof evaluateShot>,
  time: number,
) {
  if (trajectory.model === "legacy") {
    const point = ballAt(trajectory, time);
    return { ...point, groundY: 0.945, scale: 1 - 0.36 * Math.min(1, time) };
  }
  const releaseHeight = (0.958 - ballStart.y) / 0.72;
  // At t=1 the ball crosses rim height on the descending part of the arc.
  const height =
    releaseHeight +
    (rimHeight - releaseHeight + 1.45) * time -
    1.45 * time * time;
  if (trajectory.rimContact && time > 1) {
    const bounce = time - 1;
    const direction = trajectory.targetX < trajectory.rimX ? -1 : 1;
    return projectCourt(
      trajectory.targetX + direction * 0.23 * bounce,
      trajectory.targetDepth - 0.35 * bounce,
      Math.max(0, rimHeight + 0.4 * bounce - 2.8 * bounce * bounce),
    );
  }
  const travel = trajectory.made ? Math.min(time, 1) : time;
  return projectCourt(
    ballStart.x + (trajectory.targetX - ballStart.x) * travel,
    trajectory.targetDepth * travel,
    Math.max(0, height),
  );
}
