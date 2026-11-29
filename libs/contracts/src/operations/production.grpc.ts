import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const PRODUCTION_PACKAGE = 'memora.production.v1';
export const PRODUCTION_SERVICE_NAME = 'ProductionService';

export interface ListFinalQcQueueRequest {
  actor: VerifiedActor;
  orderId?: string;
  page: number;
  limit: number;
}
export interface FinalQcQueueItem {
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  attemptId: string;
  workOrderId: string;
}
export interface ListFinalQcQueueResponse {
  items: FinalQcQueueItem[];
  page: number;
  limit: number;
  total: number;
}
export interface FinalQcChecklist {
  design: boolean;
  gemstone: boolean;
  size: boolean;
  finishing: boolean;
  safety: boolean;
}
export interface RecordFinalQcRequest {
  actor: VerifiedActor;
  attemptId: string;
  result: string;
  checklist: FinalQcChecklist;
  notes?: string;
}
export interface RecordFinalQcResponse {
  qcResultId: string;
  result: string;
  orderStatus: string;
}
export interface GetOrderFinalQcProofRequest {
  orderId: string;
  finalConfirmationId: string;
}
export interface FinalQcProofItem {
  ringItemId: string;
  ringItemVersionId: string;
  qcResultId: string;
}
export interface GetOrderFinalQcProofResponse {
  ready: boolean;
  lockId?: string;
  items?: FinalQcProofItem[];
}
export interface ProductionServiceHandler {
  listFinalQcQueue(
    request: ListFinalQcQueueRequest,
  ): Promise<ListFinalQcQueueResponse>;
  recordFinalQc(request: RecordFinalQcRequest): Promise<RecordFinalQcResponse>;
  getOrderFinalQcProof(
    request: GetOrderFinalQcProofRequest,
  ): Promise<GetOrderFinalQcProofResponse>;
}

export interface ProductionServiceClient {
  listFinalQcQueue(
    request: ListFinalQcQueueRequest,
    metadata?: Metadata,
  ): Observable<ListFinalQcQueueResponse>;
  recordFinalQc(
    request: RecordFinalQcRequest,
    metadata?: Metadata,
  ): Observable<RecordFinalQcResponse>;
  getOrderFinalQcProof(
    request: GetOrderFinalQcProofRequest,
    metadata?: Metadata,
  ): Observable<GetOrderFinalQcProofResponse>;
}
