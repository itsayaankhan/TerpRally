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

export function gamePhase<Game extends string>(
  startsAt: number | null,
  now: number,
  plan: readonly { game: Game; seconds: number }[],
): {
  stage: "lobby" | Game | "results";
  stageEndsAt: string | null;
  roundIndex: number | null;
  stageStartsAt: string | null;
} {
  if (startsAt === null || now < startsAt) {
    return {
      stage: "lobby",
      stageEndsAt: startsAt === null ? null : new Date(startsAt).toISOString(),
      roundIndex: null,
      stageStartsAt: null,
    };
  }
  let endsAt = startsAt;
  for (const [roundIndex, round] of plan.entries()) {
    const beginsAt = endsAt;
    endsAt += round.seconds * 1000;
    if (now < endsAt) {
      return {
        stage: round.game,
        stageEndsAt: new Date(endsAt).toISOString(),
        roundIndex,
        stageStartsAt: new Date(beginsAt).toISOString(),
      };
    }
  }
  return {
    stage: "results",
    stageEndsAt: null,
    roundIndex: null,
    stageStartsAt: null,
  };
}
