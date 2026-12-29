import { randomInt } from 'node:crypto';
import { READABLE_CHARACTERS } from '../../../shared/readable-code';

/** 14 of 31 characters are 69 bits: nobody finds a claim by trying. */
const LENGTH = 14;
const GROUPS = /^(.{4})(.{5})(.{5})$/;
const SEPARATORS = /[\s-]/g;

export function newPickupCode(): string {
  return Array.from(
    { length: LENGTH },
    () => READABLE_CHARACTERS[randomInt(READABLE_CHARACTERS.length)],
  ).join('');
}

/** Easier to read aloud and to type. */
export function showPickupCode(code: string): string {
  return code.replace(GROUPS, '$1-$2-$3');
}

/** As it was scanned or typed. Undefined: it cannot be one. */
export function readPickupCode(typed: string): string | undefined {
  const code = typed.replace(SEPARATORS, '').toUpperCase();
  return code.length === LENGTH &&
    [...code].every((character) => READABLE_CHARACTERS.includes(character))
    ? code
    : undefined;
}
