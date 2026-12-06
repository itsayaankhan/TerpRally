import type { Hoop } from "./bucket-blitz.ts";
import type { Mode } from "./contracts.ts";

export interface BucketBlitzRound {
  game: "bucketBlitz";
  seconds: number;
  attempts: Hoop[];
}

// The ordered plan can carry other round types as those games are implemented.
export type GamePlan = [BucketBlitzRound];

const hoops: Hoop[] = [
  { x: 0.5, y: 0.35, radius: 0.095 },
  { x: 0.37, y: 0.33, radius: 0.081 },
  { x: 0.64, y: 0.31, radius: 0.076 },
  { x: 0.3, y: 0.32, radius: 0.071 },
  { x: 0.7, y: 0.28, radius: 0.066 },
];

export function gamePlan(mode: Mode): GamePlan {
  return [
    {
      game: "bucketBlitz",
      seconds: mode === "standard" ? 60 : 30,
      attempts: hoops.slice(0, mode === "standard" ? 5 : 3),
    },
  ];
}
