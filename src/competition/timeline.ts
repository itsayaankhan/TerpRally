import type { Mode, Stage } from "./contracts.ts";

const phases = [
  ["trivia", 90, 25],
  ["creativeSubmission", 60, 20],
  ["creativeVoting", 90, 25],
  ["player", 90, 24],
  ["tiebreaker", 20, 10],
] as const;

export function getPhase(
  halftimeAt: number | null,
  now: number,
  mode: Mode,
): { stage: Stage; stageEndsAt: string | null } {
  if (halftimeAt === null || now < halftimeAt) {
    return {
      stage: "lobby",
      stageEndsAt:
        halftimeAt === null ? null : new Date(halftimeAt).toISOString(),
    };
  }

  let deadline = halftimeAt;
  for (const [stage, standardSeconds, acceleratedSeconds] of phases) {
    deadline +=
      (mode === "standard" ? standardSeconds : acceleratedSeconds) * 1000;
    if (now < deadline) {
      return { stage, stageEndsAt: new Date(deadline).toISOString() };
    }
  }

  return { stage: "results", stageEndsAt: null };
}
