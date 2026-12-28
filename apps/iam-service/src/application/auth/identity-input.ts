import { BadRequestException } from '@nestjs/common';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FULL_NAME_LENGTH = 150;
const MIN_SECRET_LENGTH = 8;
const MAX_SECRET_LENGTH = 128;
const UPPERCASE_PATTERN = /[A-Z]/;
const DIGIT_PATTERN = /\d/;
const SPECIAL_PATTERN = /[^A-Za-z0-9\s]/;

const PHONE_SEPARATORS = /[\s().-]/g;
/** Mobile numbers have 9 digits after +84, landlines 9 or 10. */
const VIETNAM_PHONE = /^\+84[1-9]\d{8,9}$/;
const E164_PHONE = /^\+[1-9]\d{7,14}$/;

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new BadRequestException('Email is invalid');
  }
  return normalized;
}

export function normalizeFullName(fullName: string): string {
  const normalized = fullName.trim().replace(/\s+/g, ' ');
  if (normalized.length === 0 || normalized.length > MAX_FULL_NAME_LENGTH) {
    throw new BadRequestException('Full name is invalid');
  }
  return normalized;
}

/**
 * The one form in which IAM stores and compares phones: E.164. `0912345678`, `84912345678`
 * and `+84912345678` give the same value. A foreign number needs its `+` prefix.
 */
export function normalizePhone(phone: string): string {
  const international = toInternational(phone.replace(PHONE_SEPARATORS, ''));
  const pattern = international.startsWith('+84') ? VIETNAM_PHONE : E164_PHONE;
  if (!pattern.test(international)) {
    throw new BadRequestException('Phone is invalid');
  }
  return international;
}

/**
 * Turns an Admin search text into what a stored phone can contain: `0912` finds `+84912…`.
 * Returns undefined when the text is not a (partial) phone.
 */
export function toPhoneSearch(query: string): string | undefined {
  const compact = query.replace(PHONE_SEPARATORS, '');
  if (!/^\+?\d{3,15}$/.test(compact)) {
    return undefined;
  }
  return compact.startsWith('0') ? `+84${compact.slice(1)}` : compact;
}

/** Digits without `+`, a leading 0 or 84 stay as they are, which `normalizePhone` refuses. */
function toInternational(compact: string): string {
  if (compact.startsWith('+840')) return `+84${compact.slice(4)}`;
  if (compact.startsWith('0')) return `+84${compact.slice(1)}`;
  if (compact.startsWith('84')) return `+${compact}`;
  return compact;
}

export function assertPasswordLength(password: string): void {
  if (
    password.length < MIN_SECRET_LENGTH ||
    password.length > MAX_SECRET_LENGTH
  ) {
    throw new BadRequestException('Credentials do not meet requirements');
  }
}

export function assertValidPassword(password: string): void {
  assertPasswordLength(password);
  if (
    !UPPERCASE_PATTERN.test(password) ||
    !DIGIT_PATTERN.test(password) ||
    !SPECIAL_PATTERN.test(password)
  ) {
    throw new BadRequestException('Credentials do not meet requirements');
  }
}
