import type { ChangeRequest } from '@app/contracts';
import type { ChangeRequestResponseDto } from '../dto/change-request.dto';

/** Object that Operations stored; an unreadable value degrades to `{}` instead of failing the page. */
function parseChanges(json: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function optional(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

export function toChangeRequestResponse(
  request: ChangeRequest,
): ChangeRequestResponseDto {
  return {
    changeRequestId: request.changeRequestId,
    orderId: request.orderId,
    ringItemId: request.ringItemId,
    fromVersionId: request.fromVersionId,
    status: request.status,
    reason: request.reason,
    requestedChanges: parseChanges(request.requestedChangesJson),
    requestedAt: request.requestedAt,
    reviewedByUserId: optional(request.reviewedByUserId),
    reviewedAt: optional(request.reviewedAt),
    decisionNote: optional(request.decisionNote),
    createdVersionId: optional(request.createdVersionId),
  };
}
