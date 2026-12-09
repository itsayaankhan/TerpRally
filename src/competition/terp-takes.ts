export const prompts = [
  "What dining hall food deserves a Michelin star?",
  "Invent a UMD class that everyone would get an A+ in.",
  "If Testudo had a LinkedIn profile, what would his headline be?",
  "Invent a new UMD tradition that everyone would participate in.",
  "If UMD had its own currency, what would it be called?",
  "What should be the next flavor of Maryland Dairy ice cream?",
  "What superpower would be most useful at UMD?",
  "If UMD were a video game, what would the final boss be?",
  "What should UMD put inside a vending machine?",
  "What would Testudo spend a million dollars on?",
  "Invent a slogan that perfectly describes life at UMD.",
  "What would be the most entertaining class to watch on a livestream?",
  "Invent a new award to give UMD students at graduation.",
  "What should UMD students be able to use dining dollars for?",
  "If App Dev Club had a mascot, what would it be?",
  "What is UMD's most underrated study spot?",
  "What is the best thing to bring Testudo for good luck?",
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
