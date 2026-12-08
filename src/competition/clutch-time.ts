export const positions = [
  { id: "left-corner", label: "Left corner", x: 13, y: 19 },
  { id: "left-block", label: "Left block", x: 36, y: 31 },
  { id: "right-block", label: "Right block", x: 64, y: 31 },
  { id: "right-corner", label: "Right corner", x: 87, y: 19 },
  { id: "left-wing", label: "Left wing", x: 19, y: 56 },
  { id: "free-throw", label: "Free-throw line", x: 50, y: 50 },
  { id: "right-wing", label: "Right wing", x: 81, y: 56 },
  { id: "left-guard", label: "Left guard", x: 34, y: 80 },
  { id: "right-guard", label: "Right guard", x: 66, y: 80 },
] as const;

export type PositionId = (typeof positions)[number]["id"];

export interface ClutchRound {
  game: "clutchTime";
  seconds: number;
  sequences: PositionId[][];
  slotMs: number;
  prepareMs: number;
  leadMs: number;
  cueMs: number;
  settleMs: number;
}

export function clutchRound(
  standard: boolean,
  choose: (max: number) => number,
  demo = false,
  showcase = false,
): ClutchRound {
  const lengths = showcase
    ? [8]
    : standard
      ? [5, 7, 9]
      : demo
        ? [5, 7]
        : [3, 4];
  const slotMs = showcase ? 15_000 : standard ? 16_000 : demo ? 13_000 : 17_000;
  return {
    game: "clutchTime",
    seconds: (slotMs * lengths.length) / 1000,
    sequences: lengths.map((length) => {
      const sequence: PositionId[] = [];
      for (let index = 0; index < length; index++) {
        const available = positions.filter(
          (position) => position.id !== sequence.at(-1),
        );
        sequence.push(available[choose(available.length)].id);
      }
      return sequence;
    }),
    slotMs,
    prepareMs: 1000,
    leadMs: 800,
    cueMs: 650,
    settleMs: 450,
  };
}

export function isClutchRound(round: ClutchRound) {
  return (
    Array.isArray(round.sequences) &&
    round.sequences.length > 0 &&
    round.sequences.length <= 3 &&
    [
      round.slotMs,
      round.prepareMs,
      round.leadMs,
      round.cueMs,
      round.settleMs,
    ].every((value) => Number.isSafeInteger(value) && value > 0) &&
    round.seconds * 1000 === round.slotMs * round.sequences.length &&
    round.sequences.every(
      (sequence) =>
        isReproduction(sequence) &&
        round.prepareMs +
          round.leadMs +
          round.cueMs * sequence.length +
          round.settleMs <
          round.slotMs,
    )
  );
}

export function clutchWindow(
  round: ClutchRound,
  start: number,
  ordinal: number,
) {
  const sequence = round.sequences[ordinal];
  if (!isReproduction(sequence)) return null;
  const prepareAt = start + ordinal * round.slotMs;
  const watchAt = prepareAt + round.prepareMs;
  const cueAt = watchAt + round.leadMs;
  const settleAt = cueAt + round.cueMs * sequence.length;
  const reproduceAt = settleAt + round.settleMs;
  return {
    prepareAt,
    watchAt,
    cueAt,
    settleAt,
    reproduceAt,
    endsAt: prepareAt + round.slotMs,
  };
}

export function clutchPhase(round: ClutchRound, start: number, now: number) {
  const ordinal = Math.floor((now - start) / round.slotMs);
  if (ordinal < 0 || ordinal >= round.sequences.length) return null;
  const window = clutchWindow(round, start, ordinal);
  if (!window) return null;
  const part =
    now < window.watchAt
      ? "prepare"
      : now < window.settleAt
        ? "watch"
        : now < window.reproduceAt
          ? "ready"
          : "reproduce";
  return { ordinal, part, ...window } as const;
}

export function visibleClutchCue(
  part: "prepare" | "watch" | "ready" | "reproduce",
  sequence: readonly PositionId[] | null,
  elapsed: number,
  cueMs: number,
) {
  if (
    !sequence ||
    (part !== "prepare" && part !== "watch") ||
    elapsed < 0 ||
    elapsed % cueMs >= cueMs * 0.77
  )
    return null;
  const index = Math.floor(elapsed / cueMs);
  const active = sequence[index];
  return active ? { index, active, prior: sequence[index - 1] } : null;
}

export function isReproduction(
  value: unknown,
  length?: number,
): value is PositionId[] {
  return (
    isMemoryInput(value) &&
    value.length >= 3 &&
    (length === undefined || value.length === length)
  );
}

export function isMemoryInput(
  value: unknown,
  maximum = 9,
): value is PositionId[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= maximum &&
    value.every((id) => positions.some((position) => position.id === id))
  );
}

export function correctPrefix(
  expected: readonly PositionId[],
  received: readonly PositionId[],
) {
  let correct = 0;
  while (correct < expected.length && expected[correct] === received[correct])
    correct++;
  return correct;
}
