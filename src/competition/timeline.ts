/** Phase 1 sessions run a shared countdown, one trivia question, then results. */
export function getPhaseOne(
  startsAt: number | null,
  now: number,
  triviaSeconds: number,
): { stage: "lobby" | "trivia" | "results"; stageEndsAt: string | null } {
  if (!Number.isInteger(triviaSeconds) || triviaSeconds < 1) {
    throw new Error("Trivia duration is invalid.");
  }
  if (startsAt === null || now < startsAt) {
    return {
      stage: "lobby",
      stageEndsAt: startsAt === null ? null : new Date(startsAt).toISOString(),
    };
  }

  const triviaEndsAt = startsAt + triviaSeconds * 1000;
  if (now < triviaEndsAt) {
    return {
      stage: "trivia",
      stageEndsAt: new Date(triviaEndsAt).toISOString(),
    };
  }
  return { stage: "results", stageEndsAt: null };
}
