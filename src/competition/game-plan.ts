import { takesRounds, type TakesRound } from "./terp-takes.ts";
import { clutchRound, type ClutchRound } from "./clutch-time.ts";
import type { Hoop } from "./bucket-blitz.ts";
import type { ChampionshipWeights, Mode } from "./contracts.ts";

export interface BucketBlitzRound {
  game: "bucketBlitz";
  seconds: number;
  attempts: Hoop[];
  revealSeconds?: number;
  championshipWeights?: ChampionshipWeights;
  /** Older frozen plans have a fixed attempt pool. */
  scoring?: "timed" | "championship" | "continuous";
}

// The ordered plan can carry other round types as those games are implemented.
export type ArcadeRound =
  | BucketBlitzRound
  | ClutchRound
  | TakesRound
  | { game: "transition"; seconds: number };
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

export function demoBucketRound(): BucketBlitzRound {
  return {
    game: "bucketBlitz",
    seconds: 25,
    scoring: "championship",
    attempts: [
      { x: 0.5, y: 0.42, depth: 0.87, radius: 0.095 },
      ...hoops.slice(1),
    ].map((hoop) => ({
      ...hoop,
      radius: hoop.radius + 0.022,
      ballClearance: true,
    })),
  };
}

export function shotSlot(
  round: BucketBlitzRound,
  startsAt: number,
  now: number,
) {
  if (
    round.scoring !== "championship" ||
    now < startsAt ||
    now >= startsAt + round.seconds * 1000
  )
    return null;
  const duration = (round.seconds * 1000) / round.attempts.length;
  const ordinal = Math.floor((now - startsAt) / duration);
  return {
    ordinal,
    endsAt: new Date(startsAt + duration * (ordinal + 1)).toISOString(),
  };
}

export function continuousBucketRound(mode: Mode): BucketBlitzRound {
  return {
    game: "bucketBlitz",
    seconds: mode === "standard" ? 60 : mode === "showcase" ? 23 : 25,
    scoring: "continuous",
    attempts: [demoBucketRound().attempts[0]],
  };
}

export function rallyPlan(
  mode: Mode,
  choose: (max: number) => number,
  prompt: string,
): GamePlan {
  const full = mode === "standard";
  const showcase = mode === "showcase";
  const bucket = continuousBucketRound(mode);
  return [
    {
      ...bucket,
      ...(showcase ? { revealSeconds: 4 } : {}),
      ...(full || showcase
        ? {
            championshipWeights: { basketball: 45, memory: 10, creativity: 45 },
          }
        : {}),
      attempts: [
        {
          ...bucket.attempts[0],
          radius: 0.106,
          motion: {
            travel: 0.145,
            frequency: 0.14,
            acceleration: 0.14,
            flightMs: 590,
          },
        },
      ],
    },
    { game: "transition", seconds: showcase ? 2 : full ? 3 : 4 },
    clutchRound(full, choose, !full, showcase),
    ...(full || showcase
      ? [
          { game: "transition" as const, seconds: 2 },
          ...takesRounds(prompt, showcase),
        ]
      : []),
  ];
}
