import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import { WORK_ORDER_LIMITS, WORK_ORDER_REASONS } from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import { invalid } from '../../../shared/ring-configuration';
import { isDay, vietnamDate } from '../../../shared/vietnam-day';

export function requireWorkOrderId(id: string): string {
  return requireId(id, WORK_ORDER_REASONS.NOT_FOUND);
}

/** Nothing has an id of another form. */
export function requireId(id: string, notFound: string): string {
  if (!isUUID(id)) throw new Refusal(notFound);
  return id.toLowerCase();
}

/** Empty and absent are the same. */
export function readNote(
  field: string,
  value: string | undefined,
  maxLength: number = WORK_ORDER_LIMITS.NOTE_LENGTH,
): string | undefined {
  const text = value?.trim() ?? '';
  if (text.length > maxLength) {
    throw refused(field, `tối đa ${maxLength} ký tự`);
  }
  return text || undefined;
}

export function requireNote(field: string, value: string | undefined): string {
  const text = readNote(field, value);
  if (!text) throw refused(field, 'cần được ghi rõ');
  return text;
}

export function readDueDate(
  value: string | undefined,
  now: Date,
): string | undefined {
  if (value === undefined) return undefined;
  if (!isDay(value)) throw refused('dueDate', 'phải là ngày YYYY-MM-DD');
  if (value < vietnamDate(now)) {
    throw refused('dueDate', 'không được ở quá khứ');
  }
  return value;
}

/** 400 with what is wrong. */
export function refused(field: string, message: string): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    WORK_ORDER_REASONS.DATA_INVALID,
    [invalid(field, message)],
  );
}
