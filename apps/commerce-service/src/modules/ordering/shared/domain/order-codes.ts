import { randomInt } from 'node:crypto';
import { readableCode } from '../../../shared/readable-code';

export function newOrderCode(): string {
  return readableCode('MEM');
}

/** `orderCode` of PayOS: a new integer for every link, at most 2^53. */
export function newRequestCode(now: Date): string {
  return String(now.getTime() * 1000 + randomInt(1000));
}
