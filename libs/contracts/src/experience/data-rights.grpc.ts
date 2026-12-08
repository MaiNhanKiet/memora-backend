import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const DATA_RIGHTS_SERVICE_NAME = 'DataRightsService';

export const DATA_RIGHTS_TYPES = [
  'EXPORT_DATA',
  'DELETE_PERSONALIZATION_DATA',
  'DELETE_DIGITAL_MEMORY',
  'REVOKE_SHARED_ACCESS',
] as const;
export const DATA_RIGHTS_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
] as const;
export const DATA_RIGHTS_DECISIONS = [
  'VERIFY',
  'HOLD',
  'RESUME',
  'APPROVE',
  'REJECT',
  'START',
  'COMPLETE',
  'FAIL',
] as const;

export interface SubmitDataRightsRequest {
  readonly actor: VerifiedActor;
  readonly requestId: string;
  readonly requestType: (typeof DATA_RIGHTS_TYPES)[number];
}

export interface ListDataRightsRequestsRequest {
  readonly actor: VerifiedActor;
  readonly page: number;
  readonly limit: number;
  readonly status?: (typeof DATA_RIGHTS_STATUSES)[number];
}

export interface GetDataRightsRequest {
  readonly actor: VerifiedActor;
  readonly caseId: string;
}

export interface DecideDataRightsRequest extends GetDataRightsRequest {
  readonly decision: (typeof DATA_RIGHTS_DECISIONS)[number];
  readonly expectedRevision?: number;
  readonly reason: string;
}

export interface DataRightsCase {
  readonly caseId: string;
  readonly requestNo: string;
  readonly requestType: string;
  readonly status: string;
  readonly revision: number;
  readonly submittedAt: string;
  readonly updatedAt: string;
  readonly requesterCustomerIdentityId?: string;
  readonly assignedAdminUserId?: string;
  readonly holdReason?: string;
  readonly decisionReason?: string;
  readonly decidedAt?: string;
  readonly completedAt?: string;
  readonly history?: readonly {
    readonly action: string;
    readonly status: string;
    readonly occurredAt: string;
    readonly actorUserId?: string;
    readonly reason?: string;
  }[];
}

export interface ListDataRightsRequestsResponse {
  readonly items?: readonly DataRightsCase[];
  readonly total: number;
}

export interface DataRightsGrpcClient {
  submit(
    request: SubmitDataRightsRequest,
    metadata?: Metadata,
  ): Observable<DataRightsCase>;
  list(
    request: ListDataRightsRequestsRequest,
    metadata?: Metadata,
  ): Observable<ListDataRightsRequestsResponse>;
  get(
    request: GetDataRightsRequest,
    metadata?: Metadata,
  ): Observable<DataRightsCase>;
  decide(
    request: DecideDataRightsRequest,
    metadata?: Metadata,
  ): Observable<DataRightsCase>;
}
