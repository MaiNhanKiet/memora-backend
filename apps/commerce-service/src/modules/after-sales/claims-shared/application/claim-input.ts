import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  CLAIM_LIMITS,
  CLAIM_REASONS,
  MAX_PRICE_VND,
  type RingIntake,
} from '@app/contracts';
import { Refusal } from '../../../shared/refusal';
import { invalid } from '../../../shared/ring-configuration';

/** 400 CLAIM_DATA_INVALID with what is wrong. */
export function refused(field: string, message: string): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    CLAIM_REASONS.DATA_INVALID,
    [invalid(field, message)],
  );
}

/** Nothing has an id of another form. */
export function requireId(
  id: string,
  notFound: string = CLAIM_REASONS.NOT_FOUND,
): string {
  if (!isUUID(id)) throw new Refusal(notFound);
  return id.toLowerCase();
}

/** Undefined for an empty one. */
export function readText(
  field: string,
  value: string | undefined,
  maxLength: number = CLAIM_LIMITS.NOTE_LENGTH,
): string | undefined {
  const text = value?.trim();
  if (text && text.length > maxLength) {
    throw refused(field, `tối đa ${maxLength} ký tự`);
  }
  return text || undefined;
}

export function requireText(
  field: string,
  value: string | undefined,
  maxLength: number = CLAIM_LIMITS.NOTE_LENGTH,
): string {
  const text = readText(field, value, maxLength);
  if (!text) throw refused(field, 'cần được ghi rõ');
  return text;
}

export function requireOneOf<T extends string>(
  field: string,
  value: string,
  values: readonly T[],
): T {
  const found = values.find((item) => item === value);
  if (!found) throw refused(field, `phải là ${values.join(', ')}`);
  return found;
}

export function readAmount(
  field: string,
  value: string | undefined,
): bigint | undefined {
  if (!value) return undefined;
  const isAmount =
    /^\d{1,15}$/.test(value) && BigInt(value) <= BigInt(MAX_PRICE_VND);
  if (!isAmount) throw refused(field, 'phải là số tiền từ 0 đồng');
  return BigInt(value);
}

/** Different ones, at most 5 at once. */
export function readPictureIds(ids: readonly string[] | undefined): string[] {
  const field = 'evidenceAssetIds';
  const different = [...new Set((ids ?? []).map((id) => id.toLowerCase()))];
  if (different.length > CLAIM_LIMITS.PICTURES_AT_ONCE) {
    throw refused(field, `tối đa ${CLAIM_LIMITS.PICTURES_AT_ONCE} ảnh một lần`);
  }
  if (!different.every((id) => isUUID(id))) {
    throw refused(field, 'có ảnh không dùng được');
  }
  return different;
}

/** The staff have the ring in their hand and compared its number. Returns how it looks. */
export function requireCondition(
  { serialChecked, receivedCondition }: RingIntake,
  field: string,
): string {
  if (serialChecked !== true) {
    throw refused(
      `${field}serialChecked`,
      'cần so số seri khắc trong nhẫn trước khi nhận',
    );
  }
  return requireText(`${field}receivedCondition`, receivedCondition);
}
