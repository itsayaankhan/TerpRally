import type { ClutchRound } from "./clutch-time.ts";
import type { Hoop } from "./bucket-blitz.ts";
import type { Mode } from "./contracts.ts";

export interface BucketBlitzRound {
  game: "bucketBlitz";
  seconds: number;
  attempts: Hoop[];
  /** Older frozen plans have a fixed attempt pool. */
  scoring?: "timed";
}

// The ordered plan can carry other round types as those games are implemented.
export type ArcadeRound =
  BucketBlitzRound | ClutchRound | { game: "transition"; seconds: number };
export type GamePlan = [BucketBlitzRound, ...ArcadeRound[]];

const hoops: Hoop[] = [
  { x: 0.5, y: 0.42, depth: 0.78, radius: 0.085 },
  { x: 0.5, y: 0.35, depth: 0.94, radius: 0.073 },
  { x: 0.61, y: 0.37, depth: 0.89, radius: 0.069 },
  { x: 0.38, y: 0.35, depth: 0.95, radius: 0.065 },
  { x: 0.64, y: 0.32, depth: 1.02, radius: 0.061 },
];

export function bucketRound(mode: Mode): BucketBlitzRound {
  return {
    game: "bucketBlitz",
    seconds: mode === "standard" ? 60 : 30,
    scoring: "timed",
    attempts: hoops.slice(0, mode === "standard" ? 5 : 3),
  };
}

export function bucketHoop(
  round: BucketBlitzRound,
  ordinal: number,
): Hoop | undefined {
  return round.attempts[
    round.scoring === "timed" ? ordinal % round.attempts.length : ordinal
  ];
}
