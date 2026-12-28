import {
  BLANK_FAILURES,
  type BlankFailureCode,
  type BlankStage,
  type BlankState,
} from '@app/contracts';

/** Longest attempt. Meshy needs a few minutes. */
export const ATTEMPT_LIMIT_MS = 30 * 60 * 1000;

/** The part of the whole attempt each stage starts and ends at. */
const PERCENT: Readonly<Record<BlankStage, readonly [number, number]>> = {
  IMAGE: [0, 20],
  VIEWS: [20, 40],
  MODEL: [40, 100],
};

/** One attempt to make the blank of a design: three tasks at Meshy, one after the other. */
export interface BlankGeneration {
  /** Changes with every write. */
  readonly rev: string;
  readonly id: string;
  readonly designId: string;
  readonly customerId: string;
  /** The account that owns the file. */
  readonly userId: string;
  /** The day in Vietnam whose limit it counts for. */
  readonly day: string;
  readonly startedAt: string;
  readonly state: BlankState;
  readonly stage: BlankStage;
  readonly percent: number;
  readonly failure?: BlankFailureCode;
  readonly prompt: string;
  readonly userInput: string;
  readonly analysis: Readonly<Record<string, unknown>>;
  readonly referenceAssetId?: string;
  /**
   * Written before the paid request of a stage. Without `taskId` the answer to it never arrived:
   * the task may exist, so it is not ordered again.
   */
  readonly orderedAt?: string;
  readonly taskId?: string;
  /** Links of Meshy to the pictures of the stage before. */
  readonly images?: readonly string[];
  /** The stored file, before it is part of the design. */
  readonly assetId?: string;
  /** Tries in a row that got no answer. */
  readonly misses: number;
}

export type NewBlankGeneration = Pick<
  BlankGeneration,
  | 'id'
  | 'designId'
  | 'customerId'
  | 'userId'
  | 'day'
  | 'startedAt'
  | 'prompt'
  | 'userInput'
  | 'analysis'
  | 'referenceAssetId'
>;

export function firstStage(attempt: NewBlankGeneration) {
  return {
    ...attempt,
    state: 'RUNNING',
    stage: 'IMAGE',
    percent: 0,
    misses: 0,
  } as const;
}

export function nextStage(
  attempt: BlankGeneration,
  stage: BlankStage,
  images: readonly string[],
): BlankGeneration {
  return {
    ...attempt,
    stage,
    images,
    percent: PERCENT[stage][0],
    orderedAt: undefined,
    taskId: undefined,
    misses: 0,
  };
}

/** `progress`: of the stage, 0 to 100. Never goes back. */
export function percentAt(
  { stage, percent }: BlankGeneration,
  progress: number,
): number {
  const [start, end] = PERCENT[stage];
  const part = Math.min(100, Math.max(0, progress)) / 100;
  // 100 is for a finished attempt.
  return Math.max(
    percent,
    Math.min(99, Math.round(start + part * (end - start))),
  );
}

export function isOverdue(
  { startedAt }: BlankGeneration,
  now: number,
  graceMs = 0,
): boolean {
  return now - Date.parse(startedAt) > ATTEMPT_LIMIT_MS + graceMs;
}

/** What the customer did themselves still counts for the day. */
export function isGivenBack(failure: BlankFailureCode): boolean {
  return (
    failure !== BLANK_FAILURES.DESIGN_DELETED &&
    failure !== BLANK_FAILURES.DESIGN_CHANGED
  );
}
