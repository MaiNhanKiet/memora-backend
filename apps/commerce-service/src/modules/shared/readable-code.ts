import { randomInt } from 'node:crypto';

/** People read these codes aloud: no letter or digit looks like another one. */
export const READABLE_CHARACTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 8;

/** `prefix` and 8 characters. It can be taken: the caller tries another one then. */
export function readableCode(prefix: string): string {
  const characters = Array.from(
    { length: LENGTH },
    () => READABLE_CHARACTERS[randomInt(READABLE_CHARACTERS.length)],
  );
  return `${prefix}${characters.join('')}`;
}
