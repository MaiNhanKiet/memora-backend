import {
  ConflictException,
  NotFoundException,
  type HttpException,
} from '@nestjs/common';
import { DESIGN_REASONS, QUOTE_REASONS } from '@app/contracts';
import type { QuoteRequest } from '../domain/quote-request';
import type { QuoteChange } from './quote.repository';

const NOT_FOUND: ReadonlySet<string> = new Set([
  DESIGN_REASONS.NOT_FOUND,
  QUOTE_REASONS.REQUEST_NOT_FOUND,
  QUOTE_REASONS.NOT_FOUND,
]);

export function refusal(code: string): HttpException {
  return NOT_FOUND.has(code)
    ? new NotFoundException(code)
    : new ConflictException(code);
}

export function requireChanged(change: QuoteChange): QuoteRequest {
  if (typeof change === 'string') throw refusal(change);
  return change;
}
