import type {
  FinalQcChecklist,
  GetOrderFinalQcProofResponse,
  ListFinalQcQueueResponse,
} from '@app/contracts';

export const FINAL_QC_REPOSITORY = Symbol('FINAL_QC_REPOSITORY');

export interface RecordFinalQcInput {
  attemptId: string;
  reviewerId: string;
  result: 'PASS' | 'FAIL';
  checklist: FinalQcChecklist;
  notes?: string;
}

export interface FinalQcTarget {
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
  ): Promise<ListFinalQcQueueResponse>;
  findTarget(attemptId: string): Promise<FinalQcTarget>;
  record(
    input: RecordFinalQcInput,
    target: FinalQcTarget,
    canCreate: boolean,
  ): Promise<string>;
  getProof(
    orderId: string,
    finalConfirmationId: string,
  ): Promise<GetOrderFinalQcProofResponse>;
}
