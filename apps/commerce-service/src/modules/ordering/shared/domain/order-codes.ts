import { randomInt } from 'node:crypto';

/** Customers read these codes aloud: no letter or digit looks like another one. */
const CHARACTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 8;

export function newOrderCode(): string {
  const characters = Array.from(
    { length: LENGTH },
    () => CHARACTERS[randomInt(CHARACTERS.length)],
  );
  return `MEM${characters.join('')}`;
}

/** `orderCode` of PayOS: a new integer for every link, at most 2^53. */
export function newRequestCode(now: Date): string {
  return String(now.getTime() * 1000 + randomInt(1000));
}
