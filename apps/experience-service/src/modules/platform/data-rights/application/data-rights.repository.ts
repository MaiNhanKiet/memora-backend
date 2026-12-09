import type {
  DataRightsCase,
  DecideDataRightsRequest,
  SubmitDataRightsRequest,
} from '@app/contracts';
import type {
  DataRightsRequestType,
  DataRightsStepCode,
  Execution,
  ExecutionStep,
  ExportArchive,
} from '../domain/data-rights-execution';

export const DATA_RIGHTS_REPOSITORY = Symbol('DATA_RIGHTS_REPOSITORY');

/** What the execution job needs to know about a request. */
export interface ExecutionContext {
  readonly caseId: string;
  readonly requestNo: string;
  readonly requestType: DataRightsRequestType;
  readonly status: string;
  readonly onHold: boolean;
  readonly requesterCustomerIdentityId: string;
  readonly assignedAdminUserId?: string;
  readonly execution?: Execution;
}

/** A run may change the execution only while it owns it (same attempt and run id, RUNNING). */
export interface RunOwner {
  readonly caseId: string;
  readonly attempt: number;
  readonly runId: string;
}

export type ExecutionOutcome =
  | { readonly state: 'COMPLETED' }
  | { readonly state: 'FAILED'; readonly failureCode: string }
  | {
      readonly state: 'REJECTED';
      readonly failureCode: string;
      readonly reason: string;
    };

export interface DueExportArchive {
  readonly caseId: string;
  readonly objectKey: string;
}

export interface DataRightsRepository {
  submit(
    input: Omit<SubmitDataRightsRequest, 'actor'> & {
      customerIdentityId: string;
      userId?: string;
    },
  ): Promise<DataRightsCase>;
  list(
    page: number,
    limit: number,
    status?: string,
  ): Promise<{
    items: DataRightsCase[];
    total: number;
  }>;
  get(caseId: string): Promise<DataRightsCase>;
  /** START opens a new execution attempt in the same transaction as the decision. */
  decide(
    input: Omit<DecideDataRightsRequest, 'actor' | 'expectedRevision'> & {
      expectedRevision: number;
      adminId: string;
    },
  ): Promise<DataRightsCase>;

  // --- Execution job (DATA-01, WP-C3) ---
  loadExecution(caseId: string): Promise<ExecutionContext | undefined>;
  /**
   * Claims the execution for a run: true when the request is PROCESSING, not on hold, and the
   * attempt is RUNNING. A later run of the same attempt takes over (the stale one stops).
   */
  claimRun(owner: RunOwner): Promise<boolean>;
  /**
   * Updates one step (and the export archive) while `owner` owns the execution. A DONE or
   * FAILED step is also written to the request history. False when the run lost ownership.
   */
  recordStep(
    owner: RunOwner,
    code: DataRightsStepCode,
    step: Omit<ExecutionStep, 'code'>,
    archive?: ExportArchive,
  ): Promise<boolean>;
  /** Ends the execution: COMPLETED, FAILED or REJECTED, with a history entry. */
  finishExecution(
    owner: RunOwner,
    outcome: ExecutionOutcome,
    now: Date,
  ): Promise<boolean>;
  /** Export archives whose 7 days are over and that are not deleted yet, oldest first. */
  findExpiredArchives(now: Date, limit: number): Promise<DueExportArchive[]>;
  /** Marks the archive deleted (idempotent) and writes the history entry. */
  markArchiveDeleted(
    caseId: string,
    objectKey: string,
    now: Date,
  ): Promise<void>;
}
