import { HttpStatus } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  CAD_REFERENCE_LENGTH,
  STOCK_LIMITS,
  WORKSHOP_BLANK_REASONS,
  type WorkshopBlankChangeRequest,
  type WorkshopBlankOrderRequest,
} from '@app/contracts';
import { invalid } from '../../../shared/ring-configuration';
import { isDay, vietnamDate } from '../../../shared/vietnam-day';
import type { WorkshopTerms } from './workshop-blank.repository';

export function readTerms(
  request: WorkshopBlankOrderRequest,
  now: Date,
): WorkshopTerms {
  const { supplierName, unitCostVnd, ...rest } = readChanges(request, now);
  if (!supplierName) throw refused('supplierName', 'cần tên xưởng');
  if (unitCostVnd === undefined) throw refused('unitCostVnd', 'cần giá xưởng');
  return {
    supplierName,
    unitCostVnd,
    ...rest,
    cadReference: rest.cadReference || undefined,
  };
}

/** Only what was sent. */
export function readChanges(
  {
    supplierName,
    unitCostVnd,
    cadReference,
    expectedAt,
  }: Partial<WorkshopBlankOrderRequest & WorkshopBlankChangeRequest>,
  now: Date,
): Partial<WorkshopTerms> {
  return {
    ...(supplierName !== undefined && {
      supplierName: readText(
        'supplierName',
        supplierName,
        STOCK_LIMITS.SUPPLIER_NAME_LENGTH,
      ),
    }),
    ...(unitCostVnd !== undefined && { unitCostVnd: readCost(unitCostVnd) }),
    ...(cadReference !== undefined && {
      cadReference: readCad(cadReference),
    }),
    ...(expectedAt !== undefined && {
      expectedAt: readExpectedDay(expectedAt, now),
    }),
  };
}

export function readReason(reason: string | undefined): string {
  return readText('reason', reason ?? '', STOCK_LIMITS.REASON_MAX_LENGTH);
}

export function refused(field: string, message: string): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    WORKSHOP_BLANK_REASONS.DATA_INVALID,
    [invalid(field, message)],
  );
}

function readText(field: string, value: string, maxLength: number): string {
  const text = value.trim();
  if (text === '' || text.length > maxLength) {
    throw refused(field, `cần từ 1 đến ${maxLength} ký tự`);
  }
  return text;
}

function readCad(value: string): string {
  const text = value.trim();
  if (text.length > CAD_REFERENCE_LENGTH) {
    throw refused('cadReference', `tối đa ${CAD_REFERENCE_LENGTH} ký tự`);
  }
  return text;
}

function readCost(value: string): bigint {
  if (!/^\d{1,12}$/.test(value) || Number(value) > STOCK_LIMITS.UNIT_COST_VND) {
    throw refused('unitCostVnd', 'phải là số tiền từ 0');
  }
  return BigInt(value);
}

function readExpectedDay(value: string, now: Date): string {
  if (!isDay(value)) throw refused('expectedAt', 'phải là ngày YYYY-MM-DD');
  if (value < vietnamDate(now)) {
    throw refused('expectedAt', 'không được ở quá khứ');
  }
  return value;
}
