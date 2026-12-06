/**
 * Shared TerpRally contract for the player, board, and presenter clients.
 *
 * The server is authoritative for phase, deadlines, answers, and scores.
 * `serverNow` and `stageEndsAt` are database timestamps. Clients only render
 * the remaining time. `results` and `question.correctIndex` stay private until
 * the trivia deadline has passed. Creative voting and player identification
 * reuse `Stage` later; Phase 1 sessions travel lobby → trivia → results.
 */

export type Mode = "accelerated" | "standard";
export type Stage =
  | "lobby"
  | "trivia"
  | "creativeSubmission"
  | "creativeVoting"
  | "player"
  | "results";

export type SessionStatus = "lobby" | "live" | "completed";

export interface SessionEvent {
  opponent: string;
  tipoffAt: string;
  venue: string;
  reward: string;
  rewardNote: string;
  simulated: boolean;
  mode: Mode;
}

export interface PublicParticipant {
  displayName: string;
}

export interface PlayerState {
  displayName: string;
  /** Null until this browser's answer is stored. Other players' choices are never included. */
  choiceIndex: number | null;
}

export interface PublicQuestion {
  id: string;
  round: "trivia";
  prompt: string;
  choices: string[];
  points: number;
}

export interface RevealedQuestion extends PublicQuestion {
  correctIndex: number;
}

export interface Placement {
  displayName: string;
  score: number;
  placement: number;
  /** True when at least one other participant has the same score. Ties are not broken in Phase 1. */
  tied: boolean;
  /** True only on the snapshot belonging to this participant. */
  yours: boolean;
}

export interface SessionState {
  session: {
    id: string;
    code: string;
    status: SessionStatus;
    event: SessionEvent;
  };
  participantCount: number;
  participants: PublicParticipant[];
  participant: PlayerState | null;
  serverNow: string;
  stage: Stage;
  /** When the current lobby countdown or trivia question ends. Null before start and after results. */
  stageEndsAt: string | null;
  question: PublicQuestion | RevealedQuestion | null;
  results: Placement[] | null;
}

export interface CreateSessionRequest {
  opponent?: string;
  venue?: string;
  tipoffAt?: string;
  reward?: string;
  mode?: Mode;
  /** Whole seconds the trivia question stays open. Defaults from the selected mode. */
  triviaSeconds?: number;
}

export interface CreatedSession {
  id: string;
  code: string;
  joinPath: string;
  boardPath: string;
}

export interface JoinRequest {
  displayName: string;
}

export interface AnswerRequest {
  choiceIndex: number;
}

export interface ApiError {
  error: string;
}
