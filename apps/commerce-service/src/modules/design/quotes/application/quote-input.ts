import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  ASSESS_RESULTS,
  MAX_PRICE_VND,
  QUOTE_LIMITS,
  QUOTE_REASONS,
  type AssessResult,
  type QuoteAssessRequest,
  type QuoteDraftRequest,
  type TechnicalSpec,
  type WorkshopQuote,
} from '@app/contracts';
import {
  invalid,
  number,
  object,
  oneOf,
  text,
  type JsonCheck,
  type JsonIssue,
} from '../../../shared/ring-configuration';
import type { WorkshopCost } from '../domain/quote-request';
import { vietnamDate } from '../../shared/domain/vietnam-day';

/** Lines and tabs are fine in a note, other control characters are not. */
const WRITTEN = /^(?=[^]*\S)(?:[^\p{Cc}]|[\r\n\t])*$/u;

const note = text(WRITTEN, QUOTE_LIMITS.NOTE_LENGTH);
const reason = text(WRITTEN, QUOTE_LIMITS.REASON_LENGTH);
const measure = number({ above: 0, max: QUOTE_LIMITS.MEASURE_MM, decimals: 3 });
const technicalSpec = object(
  {
    weightG: number({ above: 0, max: QUOTE_LIMITS.WEIGHT_G, decimals: 3 }),
    bandWidthMm: measure,
    bandThicknessMm: measure,
    craftDays: number({ min: 1, max: QUOTE_LIMITS.CRAFT_DAYS, decimals: 0 }),
  },
  { faceWidthMm: measure },
);
/** Whole VND as the wire has it: text. */
const amount: JsonCheck = (value, field, issues) => {
  const isAmount = typeof value === 'string' && /^\d{1,15}$/.test(value);
  if (isAmount && Number(value) <= MAX_PRICE_VND) return;
  issues.push(invalid(field, `phải là số nguyên từ 0 đến ${MAX_PRICE_VND}`));
};
const workshopQuote = object({
  supplierName: text(WRITTEN, QUOTE_LIMITS.SUPPLIER_LENGTH),
  blankCostVnd: amount,
  leadTimeDays: number({
    min: 1,
    max: QUOTE_LIMITS.LEAD_TIME_DAYS,
    decimals: 0,
  }),
});
const validDays = number({
  min: 1,
  max: QUOTE_LIMITS.VALID_DAYS,
  decimals: 0,
});
const id: JsonCheck = (value, field, issues) => {
  if (!isUUID(value)) issues.push(invalid(field, 'phải là một id'));
};

export function readCustomerNote(value: string | undefined) {
  return readText(value, 'customerNote', note);
}

export function readRejection(value: string | undefined) {
  return readText(value, 'reason', reason);
}

export function readReturnReason(value: string | undefined): string {
  const text = readText(value, 'reason', reason);
  if (text === undefined) throw refused([missing('reason')]);
  return text;
}

export interface AssessmentInput {
  readonly result: AssessResult;
  readonly technicalSpec?: TechnicalSpec;
  readonly approvedVariantId?: string;
  readonly note?: string;
}

/** 400 `QUOTE_DATA_INVALID` with every problem, as the other readers of this file. */
export function readAssessment(request: QuoteAssessRequest): AssessmentInput {
  const { result, approvedVariantId } = request;
  const spec = withoutEmpty(request.technicalSpec);
  const written = trimmed(request.reviewNote);
  const issues: JsonIssue[] = [];
  oneOf(ASSESS_RESULTS)(result, 'result', issues);
  if (written !== undefined) note(written, 'reviewNote', issues);
  if (result === 'APPROVED') {
    if (spec) technicalSpec(spec, 'technicalSpec', issues);
    else issues.push(missing('technicalSpec'));
    if (approvedVariantId) id(approvedVariantId, 'approvedVariantId', issues);
  } else {
    if (written === undefined) issues.push(missing('reviewNote'));
    if (spec) issues.push(onlyApproved('technicalSpec'));
    if (approvedVariantId) issues.push(onlyApproved('approvedVariantId'));
  }
  requireValid(issues);
  return {
    result,
    technicalSpec: spec,
    approvedVariantId: approvedVariantId?.toLowerCase() || undefined,
    note: written,
  };
}

export interface QuoteDraft {
  readonly laborVnd: bigint;
  readonly expectedCompletionDate: string;
  readonly managerNote?: string;
  readonly workshop?: WorkshopCost;
  /** Absent: the setting. */
  readonly validDays?: number;
}

export function readDraft(
  request: QuoteDraftRequest,
  { now, needsWorkshop }: { now: Date; needsWorkshop: boolean },
): QuoteDraft {
  // Zero is not sent over gRPC.
  const { laborVnd = '0', expectedCompletionDate } = request;
  const workshop = readWorkshop(request.workshopQuote);
  const managerNote = trimmed(request.managerNote);
  const days = request.validDays ?? undefined;
  const issues: JsonIssue[] = [];
  amount(laborVnd, 'laborVnd', issues);
  if (!isDate(expectedCompletionDate)) {
    issues.push(
      invalid('expectedCompletionDate', 'phải là ngày dạng YYYY-MM-DD'),
    );
  } else if (expectedCompletionDate < vietnamDate(now)) {
    issues.push(invalid('expectedCompletionDate', 'không được ở quá khứ'));
  }
  if (managerNote !== undefined) note(managerNote, 'managerNote', issues);
  if (days !== undefined) validDays(days, 'validDays', issues);
  if (needsWorkshop && !workshop) {
    issues.push({
      code: 'WORKSHOP_QUOTE_REQUIRED',
      message: 'Phôi phải đặt xưởng nên cần thông tin báo giá của xưởng',
      field: 'workshopQuote',
    });
  } else if (!needsWorkshop && workshop) {
    issues.push({
      code: 'WORKSHOP_QUOTE_NOT_ALLOWED',
      message: 'Dùng phôi có sẵn thì không có báo giá của xưởng',
      field: 'workshopQuote',
    });
  } else if (workshop) {
    workshopQuote(workshop, 'workshopQuote', issues);
  }
  requireValid(issues);
  return {
    laborVnd: BigInt(laborVnd),
    expectedCompletionDate,
    managerNote,
    workshop: workshop && {
      supplierName: workshop.supplierName,
      blankCostVnd: BigInt(workshop.blankCostVnd),
      leadTimeDays: workshop.leadTimeDays,
    },
    validDays: days,
  };
}

function readWorkshop(
  workshop: WorkshopQuote | null | undefined,
): WorkshopQuote | undefined {
  if (!workshop) return undefined;
  const { supplierName, blankCostVnd = '0', leadTimeDays } = workshop;
  return {
    supplierName: supplierName?.trim(),
    blankCostVnd,
    leadTimeDays,
  };
}

function readText(
  value: string | undefined,
  field: string,
  check: JsonCheck,
): string | undefined {
  const written = trimmed(value);
  if (written === undefined) return undefined;
  const issues: JsonIssue[] = [];
  check(written, field, issues);
  requireValid(issues);
  return written;
}

/** Nothing but spaces is nothing. */
function trimmed(value: string | null | undefined): string | undefined {
  return value?.trim() || undefined;
}

/** `null` and `undefined` are what an absent field can be on the wire. */
function withoutEmpty<T extends object>(
  value: T | null | undefined,
): T | undefined {
  if (!value) return undefined;
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => (item ?? undefined) !== undefined,
    ),
  ) as T;
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  // 2026-02-30 would silently become another day.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function missing(field: string): JsonIssue {
  return { code: 'FIELD_REQUIRED', message: `${field}: còn thiếu`, field };
}

function onlyApproved(field: string): JsonIssue {
  return invalid(field, 'chỉ dùng khi duyệt làm được');
}

function requireValid(issues: readonly JsonIssue[]): void {
  if (issues.length > 0) throw refused(issues);
}

function refused(issues: readonly JsonIssue[]): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    QUOTE_REASONS.DATA_INVALID,
    issues,
  );
}
