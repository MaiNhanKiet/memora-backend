import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import { Refusal } from '../../../shared/refusal';
import { invalid } from '../../../shared/ring-configuration';
import { isDay } from '../../../shared/vietnam-day';

/** Nothing has an id of another form. */
export function requireId(id: string, notFound: string): string {
  if (!isUUID(id)) throw new Refusal(notFound);
  return id.toLowerCase();
}

export function requireDay(
  field: string,
  value: string,
  dataInvalid: string,
): string {
  if (!isDay(value)) {
    throw refused(field, 'phải là ngày YYYY-MM-DD', dataInvalid);
  }
  return value;
}

export function requireReason(
  value: string | undefined,
  maxLength: number,
  dataInvalid: string,
): string {
  const reason = value?.trim();
  if (!reason || reason.length > maxLength) {
    throw refused(
      'reason',
      `cần được ghi rõ, tối đa ${maxLength} ký tự`,
      dataInvalid,
    );
  }
  return reason;
}

/** Nothing for an empty one. */
export function readNote(
  value: string | undefined,
  maxLength: number,
  dataInvalid: string,
): string | undefined {
  const note = value?.trim();
  if (note && note.length > maxLength) {
    throw refused('note', `tối đa ${maxLength} ký tự`, dataInvalid);
  }
  return note || undefined;
}

/** 400 `dataInvalid` with what is wrong. */
export function refused(
  field: string,
  message: string,
  dataInvalid: string,
): ReasonedException {
  return new ReasonedException(HttpStatus.BAD_REQUEST, dataInvalid, [
    invalid(field, message),
  ]);
}
