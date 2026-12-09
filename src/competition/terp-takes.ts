export const prompts = [
  "What did Coach actually scream in the locker room at halftime?",
  "Testudo just got a technical foul. What did he say to the ref?",
  "The ref missed the most obvious travel in history. Give him a new job title.",
  "What is the most unhinged offering someone left on Testudo before finals?",
  "What excuse did you tell your professor to make tipoff tonight?",
  "Describe Route 1 traffic on game day in five words or less.",
  "Why is the Stamp escalator broken AGAIN?",
  "What is the student section really chanting right now?",
  "Testudo just launched a College Park side hustle. What is he selling?",
  "Invent a ridiculous new rule that guarantees Maryland wins by 20.",
  "What would a DOTS parking officer write on tonight's box score?",
  "Name the worst halftime snack you could possibly eat in The Wall.",
  "The XFINITY scoreboard has room for one more stat. What should it track?",
  "What is the boldest hot take you'd yell from the front row of The Wall?",
  "Invent a 3-credit UMD class where attending tonight's game is the final exam.",
  "What is inside the ultimate College Park game-day survival kit?",
  "The visiting team just called timeout in panic. What is their coach drawing up?",
  "Give the Maryland pep band an absurdly specific song request for the second half.",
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
