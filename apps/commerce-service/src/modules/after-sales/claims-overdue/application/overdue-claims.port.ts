export const OVERDUE_CLAIMS = Symbol('OVERDUE_CLAIMS');

export interface OverdueClaim {
  readonly id: string;
  readonly code: string;
  readonly dueAt: Date;
}

export interface OverdueClaims {
  /** Open ones whose due time is over and was not told yet. */
  find(now: Date): Promise<string[]>;
  /** Writes down that it is told. Undefined: somebody acted meanwhile, or another process told it. */
  mark(claimId: string, clock: () => Date): Promise<OverdueClaim | undefined>;
}
