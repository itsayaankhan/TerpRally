export const prompts = [
  "Testudo just received a technical foul. What did he say to the referee?",
  "Testudo started a side hustle. What is he selling?",
  "Name a menu item the student section would order at halftime.",
  "What would a Maryland professor write on tonight’s box score?",
  "Give the student section a five-star review in one sentence.",
  "Invent a ridiculous new rule for Maryland basketball.",
  "What would Testudo put in his game-day out-of-office message?",
  "Rename Route 1 based on your commute.",
  "What did the basketball say after bouncing straight into the stands?",
  "Invent a class where attending this game counts as the final exam.",
  "What would Testudo bring to a very competitive potluck?",
  "The scoreboard has room for one more statistic. What should it track?",
  "What should be on a College Park survival kit label?",
  "Give the pep band an extremely specific song request.",
  "Name the world's least helpful halftime strategy.",
  "What would a turtle write on its motivational locker-room poster?",
  "Invent a game-day weather alert for College Park.",
  "What would the court say if it could write its own player introduction?",
] as const;

export type TakesRound =
  | { game: "takesIntro"; seconds: number; prompt: string }
  | { game: "takesSubmit" | "takesOutro"; seconds: number }
  | { game: "takesVote"; seconds: number; maxComparisons?: number };

export function takesRounds(prompt: string, showcase = false): TakesRound[] {
  return [
    { game: "takesIntro", seconds: showcase ? 3 : 5, prompt },
    { game: "takesSubmit", seconds: showcase ? 25 : 45 },
    showcase
      ? { game: "takesVote", seconds: 25, maxComparisons: 3 }
      : { game: "takesVote", seconds: 55 },
    { game: "takesOutro", seconds: showcase ? 2 : 3 },
  ];
}
