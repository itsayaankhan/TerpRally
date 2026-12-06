export type Mode = "accelerated" | "standard";
export type Stage =
  | "lobby"
  | "trivia"
  | "creativeSubmission"
  | "creativeVoting"
  | "player"
  | "tiebreaker"
  | "results";

export interface Lobby {
  event: {
    opponent: string;
    tipoffAt: string;
    venue: string;
    reward: string;
    simulated: boolean;
    mode: Mode;
  };
  participantCount: number;
  participant: { displayName: string } | null;
  serverNow: string;
  stage: Stage;
  stageEndsAt: string | null;
}

export interface JoinRequest {
  displayName: string;
}

export interface ApiError {
  error: string;
}
