import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException } from '@app/common';
import {
  MAX_PRICE_VND,
  SHORTAGE_NOTE_LENGTH,
  SHORTAGE_REASONS,
  type ShortageAnswerRequest,
  type ShortageChoiceRequest,
} from '@app/contracts';
import { invalid } from '../../../shared/ring-configuration';
import { isDay, vietnamDate } from '../../../shared/vietnam-day';
import type { ManagerAnswer } from '../../shared/domain/shortage';
import type { CustomerChoice } from './shortage.repository';

/** Either a day, today or later, or that the part cannot be bought. */
export function readAnswer(
  { expectedAt, unavailable, note }: ShortageAnswerRequest,
  now: Date,
): ManagerAnswer {
  const isUnavailable = unavailable ?? false;
  if (Boolean(expectedAt) === isUnavailable) {
    throw refused(
      'expectedAt',
      'cần ngày dự kiến, hoặc báo không mua được, không cả hai',
    );
  }
  if (expectedAt && !isDay(expectedAt)) {
    throw refused('expectedAt', 'phải là ngày dạng YYYY-MM-DD');
  }
  if (expectedAt && expectedAt < vietnamDate(now)) {
    throw refused('expectedAt', 'không được ở quá khứ');
  }
  const written = note?.trim() || undefined;
  if (written && written.length > SHORTAGE_NOTE_LENGTH) {
    throw refused('note', `tối đa ${SHORTAGE_NOTE_LENGTH} ký tự`);
  }
  return { expectedAt: expectedAt || undefined, isUnavailable, note: written };
}

export function readChoice({
  choice,
  gemstoneId,
  expectedPriceVnd,
}: ShortageChoiceRequest): CustomerChoice {
  if (choice === 'WAIT' || choice === 'CANCEL') {
    if (!gemstoneId && !expectedPriceVnd) return { kind: choice };
    throw refused('gemstoneId', 'chỉ gửi viên đá và giá khi đổi đá');
  }
  if (choice !== 'SUBSTITUTE') {
    throw refused('choice', 'phải là WAIT, SUBSTITUTE hoặc CANCEL');
  }
  if (!gemstoneId || !isUUID(gemstoneId)) {
    throw refused('gemstoneId', 'cần id của viên đá muốn đổi');
  }
  // A ring can cost 0, and 0 is on the wire for an optional field.
  if (
    !expectedPriceVnd ||
    !/^\d{1,15}$/.test(expectedPriceVnd) ||
    Number(expectedPriceVnd) > MAX_PRICE_VND
  ) {
    throw refused('expectedPriceVnd', 'cần giá nhẫn bạn đã xem');
  }
  return {
    kind: 'SUBSTITUTE',
    gemstoneId: gemstoneId.toLowerCase(),
    expectedPriceVnd: BigInt(expectedPriceVnd),
  };
}

function refused(field: string, message: string): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    SHORTAGE_REASONS.DATA_INVALID,
    [invalid(field, message)],
  );
}
