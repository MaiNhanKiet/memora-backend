import type {
  ApplyFinalQcDispositionResponse,
  FinalQcChecklist,
  FinalQcQueueStatus,
  GetOrderFinalQcProofResponse,
  ListFinalQcQueueResponse,
} from '@app/contracts';

export const FINAL_QC_REPOSITORY = Symbol('FINAL_QC_REPOSITORY');

export interface RecordFinalQcInput {
  attemptId: string;
  reviewerId: string;
  workOrderId?: string;
  result: 'PASS' | 'FAIL';
  checklist: FinalQcChecklist;
  notes?: string;
}

export interface ReworkFinalQcInput {
  qcResultId: string;
  managerId: string;
  stepId: string;
  reason: string;
}

export interface FinalQcTarget {
  attemptId: string;
  orderId: string;
  finalConfirmationId: string;
  ringItemId: string;
  ringItemVersionId: string;
}

export interface FinalQcRepository {
  queue(
    orderId: string | undefined,
    page: number,
    limit: number,
    status: FinalQcQueueStatus,
  ): Promise<ListFinalQcQueueResponse>;
  findTarget(attemptId: string): Promise<FinalQcTarget>;
  findDispositionTarget(qcResultId: string): Promise<FinalQcTarget>;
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
  getProof(
    orderId: string,
    finalConfirmationId: string,
  ): Promise<GetOrderFinalQcProofResponse>;
}
