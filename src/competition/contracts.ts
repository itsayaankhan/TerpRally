import type { PositionId } from "./clutch-time.ts";
import type { Hoop, ShotInput } from "./bucket-blitz.ts";

export type Mode = "accelerated" | "standard" | "showcase";
export type Stage = "lobby" | "trivia" | "results";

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

export interface LegacySessionState {
  format: "legacyTrivia";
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
  eventTitle?: string;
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

export interface ShotRequest extends ShotInput {
  attemptId: string;
  ordinal?: number;
}

export interface ContinuousShotRequest extends ShotInput {
  shotId: string;
  releasedAtMs?: number;
}

export interface ContinuousShotReceipt {
  shotId: string;
  hoopX?: number;
  made: boolean;
  precision: number;
  baskets: number;
  shots: number;
}

export interface BucketShot {
  id: string;
  ordinal: number;
  made: boolean;
  precision: number;
}

export interface BucketPlayer {
  displayName: string;
  completedAttempts: number;
  baskets: number;
  attempt: { id: string; ordinal: number; hoop: Hoop } | null;
  lastShot: BucketShot | null;
}

export interface BucketResult {
  displayName: string;
  baskets: number;
  completedAttempts: number;
  precisionTotal: number;
  yours: boolean;
}

export interface ClutchState {
  ordinal: number;
  count: number;
  length: number;
  part: "prepare" | "watch" | "ready" | "reproduce";
  cueAt: string;
  cueMs: number;
  endsAt: string;
  completed: number;
  locked: boolean;
  submittedCount?: number;
  shownSequence: PositionId[] | null;
}

export interface ClutchResult {
  correctPositions: number;
  perfectSequences: number;
  attemptedSequences: number;
}

export interface ArcadeResult extends BucketResult {
  clutch: ClutchResult | null;
  rank?: number;
  creativePerformance?: number;
  performance?: number;
}

export interface ChampionshipWeights {
  basketball: number;
  memory: number;
  creativity: number;
}

export interface ArcadeSessionState {
  format: "arcade";
  session: LegacySessionState["session"] & { title: string };
  participantCount: number;
  participant: BucketPlayer | null;
  serverNow: string;
  stage:
    | "lobby"
    | "bucketBlitz"
    | "transition"
    | "clutchTime"
    | "results"
    | "reveal"
    | "takesIntro"
    | "takesSubmit"
    | "takesVote"
    | "takesOutro";
  stageEndsAt: string | null;
  roundIndex: number | null;
  bucket: {
    totalAttempts: number | null;
    continuousHoop?: Hoop;
    slot?: { ordinal: number; endsAt: string };
    completedAttempts: number;
    baskets: number;
  } | null;
  stageStartsAt: string | null;
  nextGame?: "clutchTime" | "terpTakes" | "championship";
  clutch: ClutchState | null;
  clutchTotalPositions: number | null;
  results: ArcadeResult[] | null;
  championshipDemo?: true;
  championshipWeights?: ChampionshipWeights;
  fullRally?: true;
  takes?: {
    prompt: string;
    responses: number;
    votes: number;
    assigned: number;
    submitted: boolean;
    matchup: { id: string; left: string; right: string } | null;
    moderation?: {
      rejected: number;
      entries: { id: string; text: string; hidden: boolean }[];
    };
  };
  championship?: {
    winner: string | null;
    revealAt: string;
    rewardReference: string | null;
    distributedAt?: string | null;
    creativeScored?: boolean;
  };
  topTakes?: {
    prompt: string;
    entries: {
      text: string;
      author: string;
      wins: number;
      comparisons: number;
    }[];
  };
}

export type SessionState = LegacySessionState | ArcadeSessionState;
