import type { Mode } from "./contracts.ts";

/** Fictional demonstration event. Reward copy is an example, not a sponsorship. */
export const demonstration = {
  opponent: "Michigan State",
  venue: "XFINITY Center",
  tipoffAt: "2027-01-23T19:00:00-05:00",
  reward: "Example reward · $25 dining gift card",
  rewardNote: "Example only. Not a real sponsorship or prize.",
  mode: "accelerated" as Mode,
  triviaSeconds: { accelerated: 20, standard: 45 } as const,
  countdownSeconds: 5,
};
