export interface ChangeRequestRecord {
  readonly changeRequestId: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly fromVersionId: string;
  readonly status: string;
  readonly reason: string;
  readonly requestedChanges: Readonly<Record<string, unknown>>;
  readonly requestedAt: Date;
  readonly reviewedByUserId: string | undefined;
  readonly reviewedAt: Date | undefined;
  readonly decisionNote: string | undefined;
  readonly createdVersionId: string | undefined;
}

export interface ChangeRequestWrite {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly fromVersionId: string;
  readonly customerIdentityId: string;
  readonly reason: string;
  readonly requestedChanges: Readonly<Record<string, unknown>>;
}

export interface ChangeRequestFilter {
  readonly status: string;
  readonly orderId: string | undefined;
  readonly offset: number;
  readonly limit: number;
}

export interface ChangeRequestDecisionWrite {
  readonly changeRequestId: string;
  readonly reviewerUserId: string;
  readonly note: string | undefined;
}

export interface ChangeRequestRepository {
  /**
   * True while an ACTIVE production design lock exists for the order (production.design_locks,
   * owned by Operations): the "Lock" after which a design change request is refused.
   */
  hasActiveDesignLock(orderId: string): Promise<boolean>;

  findSubmittedByRingItem(
    ringItemId: string,
  ): Promise<ChangeRequestRecord | undefined>;

  /**
   * Inserts a SUBMITTED request. Throws {@link ChangeRequestAlreadySubmittedError} when the
   * partial unique index (one SUBMITTED per ring item) refuses the row.
   */
  create(write: ChangeRequestWrite): Promise<ChangeRequestRecord>;

  findById(changeRequestId: string): Promise<ChangeRequestRecord | undefined>;

  /**
   * Runs `work` while holding a transaction-scoped advisory lock on the change request, so two
   * decisions on the same request are serialized. Keep `work` short: no remote calls inside.
   */
  runExclusive<T>(changeRequestId: string, work: () => Promise<T>): Promise<T>;

  /** SUBMITTED: oldest first. Other statuses: most recently decided first. */
  list(
    filter: ChangeRequestFilter,
  ): Promise<{ items: readonly ChangeRequestRecord[]; total: number }>;

  /**
   * Compare-and-set REJECTED: updates only while the row is still SUBMITTED. Returns the updated
   * row, or undefined when somebody else decided it first.
   */
  decide(
    write: ChangeRequestDecisionWrite,
  ): Promise<ChangeRequestRecord | undefined>;

  /** Compare-and-set SUBMITTED to APPROVING, storing the approver and note (G05.2b). */
  beginApproval(
    write: ChangeRequestDecisionWrite,
  ): Promise<ChangeRequestRecord | undefined>;

  /** Compare-and-set APPROVING to APPLIED with the Commerce version id. */
  completeApproval(
    changeRequestId: string,
    createdVersionId: string,
  ): Promise<ChangeRequestRecord | undefined>;

  /** Compare-and-set APPROVING back to SUBMITTED (the base version went stale); clears the decision. */
  revertApproval(
    changeRequestId: string,
  ): Promise<ChangeRequestRecord | undefined>;
}

/** The one-SUBMITTED-per-ring-item unique index refused an insert (a concurrent submit). */
export class ChangeRequestAlreadySubmittedError extends Error {
  constructor() {
    super('CHANGE_REQUEST_ALREADY_SUBMITTED');
    this.name = 'ChangeRequestAlreadySubmittedError';
  }
}

export const CHANGE_REQUEST_REPOSITORY = Symbol('CHANGE_REQUEST_REPOSITORY');
