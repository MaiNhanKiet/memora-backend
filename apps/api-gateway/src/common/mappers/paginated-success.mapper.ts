import {
  SuccessResponse,
  toPaginationMeta,
  type GrpcPaginationWire,
} from '@app/common';

export function toPaginatedSuccessResponse<T>(
  result: { data?: T[]; pagination: GrpcPaginationWire },
  message?: string,
): SuccessResponse<T[]> {
  return new SuccessResponse(result.data ?? [], {
    ...(message === undefined ? {} : { message }),
    meta: toPaginationMeta(result.pagination),
  });
}
