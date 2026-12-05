import type { ChangeRequest } from '@app/contracts';
import type { ChangeRequestRecord } from './change-request.repository';

export function toChangeRequest(record: ChangeRequestRecord): ChangeRequest {
  return {
    changeRequestId: record.changeRequestId,
    orderId: record.orderId,
    ringItemId: record.ringItemId,
    fromVersionId: record.fromVersionId,
    status: record.status,
    reason: record.reason,
    requestedChangesJson: JSON.stringify(record.requestedChanges),
    requestedAt: record.requestedAt.toISOString(),
    ...(record.reviewedByUserId === undefined
      ? {}
      : { reviewedByUserId: record.reviewedByUserId }),
    ...(record.reviewedAt === undefined
      ? {}
      : { reviewedAt: record.reviewedAt.toISOString() }),
    ...(record.decisionNote === undefined
      ? {}
      : { decisionNote: record.decisionNote }),
    ...(record.createdVersionId === undefined
      ? {}
      : { createdVersionId: record.createdVersionId }),
  };
}
