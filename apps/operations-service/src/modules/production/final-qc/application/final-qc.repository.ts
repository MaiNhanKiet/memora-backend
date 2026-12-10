import type { AttemptFinalQcResult } from '@app/contracts';
import type { StoredQcEvidence } from './final-qc-evidence.use-case';
import type {
  ApplyFinalQcDispositionResponse,
  CertifiedStoneDecision,
  FinalQcChecklist,
  FinalQcLaserExecution,
  FinalQcQueueItem,
  FinalQcQueueStatus,
  GetOrderFinalQcProofResponse,
  ResolveHandoverExceptionResponse,
  ListFinalQcQueueResponse,
  FinalQcScrapDecision,
  ProductionWriteOffItem,
  ProductionWriteOffMovement,
} from '@app/contracts';
import type { StoredEngraving } from '../../work-orders/application/work-order.repository';

export const FINAL_QC_REPOSITORY = Symbol('FINAL_QC_REPOSITORY');

/** What the Manager checks the engraving against; empty for a NONE ring. */
export interface FinalQcEngravingEvidence {
  engraving?: StoredEngraving;
  laserExecution?: FinalQcLaserExecution;
}

/** Queue item as stored: the use case swaps the asset key for a signed URL. */
export type FinalQcQueueRecord = Omit<FinalQcQueueItem, 'engraving'> & {
  engraving?: StoredEngraving;
};

export interface FinalQcQueueRecords extends Omit<
  ListFinalQcQueueResponse,
  'items'
> {
  items: FinalQcQueueRecord[];
}

export interface RecordFinalQcInput {
  evidence?: StoredQcEvidence[];
  attemptId: string;
  reviewerId: string;
  workOrderId?: string;
  result: 'PASS' | 'FAIL';
  checklist: FinalQcChecklist;
  notes?: string;
  measuredSizeBefore?: number;
  measuredSizeAfter?: number;
}

export interface FinalQcDispositionInput {
  qcResultId: string;
  managerId: string;
  reason: string;
}

export interface ReworkFinalQcInput extends FinalQcDispositionInput {
  evidenceNote: string;
  stepId: string;
}

export interface ScrapFinalQcInput extends FinalQcDispositionInput {
  evidenceNote: string;
  materials: ProductionWriteOffItem[];
}

export interface ScrapDecision extends FinalQcScrapDecision {
  workOrderId: string;
  workOrderStatus: string;
}

export interface RemakeDecision {
  newAttemptId: string;
  managerId: string;
  workOrder?: { id: string; status: string };
}

export interface ResolveScrapInput {
  exceptionId: string;
  managerId: string;
  reason: string;
  certifiedStoneDecisions: CertifiedStoneDecision[];
}

export interface ScrapRecovery extends RemakeDecision {
  recoveryId: string;
  writeOffs: ProductionWriteOffMovement[];
  approvedSelections: CertifiedStoneDecision[][];
}

export interface FinalQcTarget {
  attemptId: string;
  orderId: string;
  finalConfirmationId: string;
  ringItemId: string;
  ringItemVersionId: string;
}

export interface ResolveHandoverInput {
  exceptionId: string;
  requestId: string;
  managerId: string;
  decision: 'PROCEED' | 'REWORK';
  reason: string;
  stepId?: string;
}

export interface FinalQcRepository {
  resolveHandoverException(
    input: ResolveHandoverInput,
  ): Promise<ResolveHandoverExceptionResponse>;
  acknowledgeHandoverRecovery(
    orderId: string,
    recoveryId: string,
  ): Promise<void>;
  isHandoverRecoveryRing(target: FinalQcTarget): Promise<boolean>;
  /** QC history of the attempt: Final QC, or the after-sales QC of its claim (08). 404 when unknown. */
  listQcResults(attemptId: string): Promise<
    (Omit<AttemptFinalQcResult, 'evidence'> & {
      evidence: StoredQcEvidence[];
      reviewerId: string;
    })[]
  >;
  assertCanUploadEvidence(
    target: FinalQcTarget,
    reviewerId: string,
  ): Promise<void>;
  queue(
    orderId: string | undefined,
    page: number,
    limit: number,
    status: FinalQcQueueStatus,
  ): Promise<FinalQcQueueRecords>;
  /** FINGERPRINT / SOUNDWAVE of the ring's locked package; undefined for a NONE ring. */
  findEngravingSource(
    target: FinalQcTarget,
  ): Promise<'FINGERPRINT' | 'SOUNDWAVE' | undefined>;
  /**
   * Locked artwork and laser result of the attempt's primary Work Order. For claim work (08): the
   * claim's latest Work Order of the attempt, only when it re-engraves.
   */
  findEngravingEvidence(attemptId: string): Promise<FinalQcEngravingEvidence>;
  /** 08: the claim the attempt belongs to, undefined for an original-order attempt; 404 when unknown. */
  findAttemptClaimId(attemptId: string): Promise<string | undefined>;
  findTarget(attemptId: string): Promise<FinalQcTarget>;
  findDispositionTarget(qcResultId: string): Promise<FinalQcTarget>;
  findScrapTarget(exceptionId: string): Promise<FinalQcTarget>;
  beginScrapRecovery(
    input: ResolveScrapInput,
    target: FinalQcTarget,
    sourceWorkOrderId: string,
    canCreate: boolean,
  ): Promise<ScrapRecovery>;
  allowRecoveryReselection(
    recoveryId: string,
    selection: CertifiedStoneDecision[],
  ): Promise<void>;
  claimTarget(
    attemptId: string,
    reviewerId: string,
  ): Promise<
    | {
        claimId: string;
        workOrderId: string;
        paidService: boolean;
        requestedSize?: number;
        /** The claim work re-engraves the locked FINGERPRINT / SOUNDWAVE artwork (C-12). */
        engraved: boolean;
      }
    | undefined
  >;
  recordClaimQc(
    claimId: string,
    requestId: string,
    input: RecordFinalQcInput,
  ): Promise<string>;
  record(
    input: RecordFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<string>;
  applyDisposition(
    input: ReworkFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<ApplyFinalQcDispositionResponse>;
  beginRemake(
    input: FinalQcDispositionInput,
    target: FinalQcTarget,
    sourceWorkOrderId: string,
    canCreate: boolean,
  ): Promise<RemakeDecision>;
  beginScrap(
    input: ScrapFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<ScrapDecision>;
  completeScrap(
    input: ScrapFinalQcInput,
    target: FinalQcTarget,
    writeOffs: ProductionWriteOffMovement[],
  ): Promise<ScrapDecision>;
  getProof(
    orderId: string,
    finalConfirmationId: string,
    recoveryId?: string,
    purpose?: 'BEGIN_HANDOVER_RECOVERY',
  ): Promise<GetOrderFinalQcProofResponse>;
}
