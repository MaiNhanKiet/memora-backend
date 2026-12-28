import { BadRequestException, HttpStatus } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  CATALOG_CODE_PATTERN,
  CATALOG_LIMITS,
  CATALOG_REASONS,
  CATALOG_SKU_PATTERN,
} from '@app/contracts';
import { isISO8601, isUUID } from 'class-validator';
import {
  invalid,
  number,
  text,
  type JsonIssue,
} from '../../../shared/ring-configuration';

export const codeText = text(CATALOG_CODE_PATTERN, CATALOG_LIMITS.CODE_LENGTH);
export const skuText = text(CATALOG_SKU_PATTERN, CATALOG_LIMITS.SKU_LENGTH);
export const nameText = text(/\S/, CATALOG_LIMITS.NAME_LENGTH);
/** Millimetres and grams. */
export const measure = number({
  above: 0,
  max: CATALOG_LIMITS.MEASURE,
  decimals: 3,
});

export function requireValid(issues: readonly JsonIssue[]): void {
  if (issues.length === 0) return;
  throw new ReasonedException(
    HttpStatus.BAD_REQUEST,
    CATALOG_REASONS.DATA_INVALID,
    issues,
  );
}

/** `undefined` with an issue when the text is not JSON. */
export function parseJson(
  json: string,
  field: string,
  issues: JsonIssue[],
): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    issues.push(invalid(field, 'không phải JSON hợp lệ'));
    return undefined;
  }
}

export function requireUuid(value: string, field: string): string {
  if (!isUUID(value)) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return value.toLowerCase();
}

export function optionalUuid(
  value: string | undefined,
  field: string,
): string | undefined {
  return value ? requireUuid(value, field) : undefined;
}

export function readExpectedUpdatedAt(
  value: string | undefined,
): Date | undefined {
  if (!value) return undefined;
  if (!isISO8601(value, { strict: true })) {
    throw new BadRequestException('Invalid expectedUpdatedAt parameter');
  }
  return new Date(value);
}

/** A PATCH that names no field is a mistake of the caller, not a success. */
export function requireChange(changes: Readonly<Record<string, unknown>>) {
  if (Object.values(changes).every((value) => value === undefined)) {
    throw new BadRequestException(CATALOG_REASONS.NOTHING_TO_CHANGE);
  }
}
