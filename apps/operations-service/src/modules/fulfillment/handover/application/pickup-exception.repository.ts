import type { PickupRingIssue } from '@app/contracts';

export const PICKUP_EXCEPTION_REPOSITORY = Symbol(
  'PICKUP_EXCEPTION_REPOSITORY',
);

export interface PickupEvidencePhoto {
  readonly bytes: Buffer;
  readonly contentType: string;
  readonly checksum: string;
}

export interface ReportPickupException {
  readonly orderId: string;
  readonly requestId: string;
  readonly issueCode: PickupRingIssue;
  /** Lower-case, sorted, 1 or 2 ids. */
  readonly ringItemIds: readonly string[];
  readonly note: string;
  readonly evidence?: PickupEvidencePhoto;
  readonly actorId: string;
}

export interface StoredPickupException {
  readonly id: string;
  readonly orderId: string;
  readonly issueCode: PickupRingIssue;
  readonly ringItemIds: string[];
  readonly note: string;
  readonly evidenceChecksum?: string;
  readonly evidenceKey?: string;
  readonly evidenceContentType?: string;
  readonly recoveryId: string;
  readonly productionExceptionIds: string[];
  readonly revokedSessionIds: string[];
  readonly reportedByUserId: string;
  readonly reportedAt: Date;
  /** The recovery is still open (its HANDOVER_DAMAGE_EXCEPTION event is unprocessed). */
  readonly recoveryOpen: boolean;
}

export interface PickupExceptionRepository {
  findByRequest(
    orderId: string,
    requestId: string,
  ): Promise<StoredPickupException | undefined>;
  /**
   * In one transaction: cancels the order's open pickup sessions (and QR), opens
   * the handover recovery and records the exception. Returns the stored
   * exception of the same requestId (`created: false`) when a concurrent call
   * won the race.
   */
  report(
    input: ReportPickupException,
  ): Promise<{ saved: StoredPickupException; created: boolean }>;
  get(
    orderId: string,
    exceptionId: string,
  ): Promise<StoredPickupException | undefined>;
  /** 07: the order's pickup exceptions, newest first; `openOnly` keeps those whose recovery is open. */
  list(orderId: string, openOnly: boolean): Promise<StoredPickupException[]>;
  signEvidence(key: string, contentType: string): Promise<string | undefined>;
}
