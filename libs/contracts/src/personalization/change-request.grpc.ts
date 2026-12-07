import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

// PERSO-023..025: design change requests (ChangeRequestService in personalization.proto).

export const PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME =
  'ChangeRequestService';

export const CHANGE_REQUEST_STATUSES = [
  'SUBMITTED',
  'APPROVING',
  'APPLIED',
  'REJECTED',
] as const;
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number];

export const CHANGE_REQUEST_DECISIONS = ['APPROVE', 'REJECT'] as const;
export type ChangeRequestDecision = (typeof CHANGE_REQUEST_DECISIONS)[number];

export interface CreateChangeRequestRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  reason: string;
  /** JSON text of a non-empty object. */
  requestedChangesJson: string;
}

export interface ChangeRequest {
  changeRequestId: string;
  orderId: string;
  ringItemId: string;
  fromVersionId: string;
  status: string;
  reason: string;
  /** JSON text of an object. */
  requestedChangesJson: string;
  /** ISO-8601 UTC. */
  requestedAt: string;
  reviewedByUserId?: string;
  reviewedAt?: string;
  decisionNote?: string;
  createdVersionId?: string;
}

export interface ListChangeRequestsRequest {
  actor: VerifiedActor;
  status?: string;
  orderId?: string;
  page: number;
  limit: number;
}

export interface ListChangeRequestsResponse {
  items: ChangeRequest[];
  total: number;
  page: number;
  limit: number;
}

export interface DecideChangeRequestRequest {
  actor: VerifiedActor;
  changeRequestId: string;
  /** APPROVE | REJECT */
  decision: string;
  note?: string;
}

export interface ChangeRequestServiceHandler {
  createChangeRequest(
    request: CreateChangeRequestRequest,
  ): Promise<ChangeRequest>;
  listChangeRequests(
    request: ListChangeRequestsRequest,
  ): Promise<ListChangeRequestsResponse>;
  decideChangeRequest(
    request: DecideChangeRequestRequest,
  ): Promise<ChangeRequest>;
}

export interface PersonalizationChangeRequestServiceClient {
  createChangeRequest(
    request: CreateChangeRequestRequest,
    metadata?: Metadata,
  ): Observable<ChangeRequest>;
  listChangeRequests(
    request: ListChangeRequestsRequest,
    metadata?: Metadata,
  ): Observable<ListChangeRequestsResponse>;
  decideChangeRequest(
    request: DecideChangeRequestRequest,
    metadata?: Metadata,
  ): Observable<ChangeRequest>;
}
