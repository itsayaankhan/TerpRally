export interface Hoop {
  x: number;
  y: number;
  radius: number;
}

export interface ShotInput {
  directionX: number;
  directionY: number;
  power: number;
}

export const ballStart = { x: 0.5, y: 0.87 };
const gravity = 2;
const floor = 0.94;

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

export function gestureShot(dx: number, dy: number): ShotInput | null {
  const distance = Math.hypot(dx, dy);
  const candidate = {
    directionX: dx / distance,
    directionY: dy / distance,
    power: Math.min(1, distance / 0.42),
  };
  return isShotInput(candidate) ? candidate : null;
}

export function evaluateShot(shot: ShotInput, hoop: Hoop) {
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
  return { vx, vy, duration, hoopTime, made, precision };
}

export function ballAt(trajectory: { vx: number; vy: number }, time: number) {
  return {
    x: ballStart.x + trajectory.vx * time,
    y: ballStart.y - trajectory.vy * time + (gravity * time * time) / 2,
  };
}
