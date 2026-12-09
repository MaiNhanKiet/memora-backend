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

export const DATA_RIGHTS_STEP_STATUSES = [
  'PENDING',
  'RUNNING',
  'DONE',
  'FAILED',
] as const;
export const DATA_RIGHTS_EXECUTION_STATES = [
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'REJECTED',
] as const;
export const DATA_RIGHTS_EXPORT_STATUSES = ['READY', 'EXPIRED'] as const;

export interface DataRightsExecutionStep {
  readonly code: string;
  readonly status: (typeof DATA_RIGHTS_STEP_STATUSES)[number];
  readonly startedAt?: string;
  readonly finishedAt?: string;
  readonly detail?: string;
  readonly errorCode?: string;
}

/** DATA-01 (WP-C3): progress of the background execution started by START. */
export interface DataRightsExecution {
  readonly attempt: number;
  readonly startedAt: string;
  readonly finishedAt?: string;
  readonly state: (typeof DATA_RIGHTS_EXECUTION_STATES)[number];
  readonly failureCode?: string;
  readonly steps?: readonly DataRightsExecutionStep[];
}

/** EXPORT_DATA only: the archive sent to the requester. Its URL is never returned. */
export interface DataRightsExportInfo {
  readonly status: (typeof DATA_RIGHTS_EXPORT_STATUSES)[number];
  readonly sizeBytes: number;
  readonly fileCount: number;
  readonly expiresAt: string;
  readonly emailedAt?: string;
  readonly deletedAt?: string;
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
  readonly execution?: DataRightsExecution;
  readonly exportInfo?: DataRightsExportInfo;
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
