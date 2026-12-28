import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  QUOTE_REASONS,
  QUOTE_STAGES,
  type PaginatedGrpcResult,
  type QuoteStaffListRequest,
} from '@app/contracts';
import type { QuoteRequest } from '../domain/quote-request';
import { refusal } from './quote-errors';
import type { QuoteRepository } from './quote.repository';

export async function requireRequest(
  quotes: QuoteRepository,
  requestId: string,
): Promise<QuoteRequest> {
  const request = isUUID(requestId) ? await quotes.find(requestId) : undefined;
  if (!request) throw refusal(QUOTE_REASONS.REQUEST_NOT_FOUND);
  return request;
}

/** One page of the staff list, shown as the reader may see it. */
export async function listPage<T>(
  quotes: QuoteRepository,
  { pagination: { page, limit }, stage }: QuoteStaffListRequest,
  show: (requests: readonly QuoteRequest[]) => Promise<T[]>,
): Promise<PaginatedGrpcResult<T>> {
  if (stage && !QUOTE_STAGES.includes(stage)) {
    throw new BadRequestException('Invalid filter');
  }
  const { items, total } = await quotes.list({
    stage: stage || undefined,
    ...getPaginationOffset(page, limit),
  });
  return {
    data: await show(items),
    pagination: {
      page,
      limit,
      total,
      totalPages: computeTotalPages(total, limit),
    },
  };
}
