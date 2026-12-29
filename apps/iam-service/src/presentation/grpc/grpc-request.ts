import { BadRequestException } from '@nestjs/common';

const MAX_CREDENTIAL_LENGTH = 4096;
const MAX_ID_TOKEN_LENGTH = 8192;
const MAX_CODE_LENGTH = 80;
const MAX_CODES = 32;
const USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function requireText(
  value: string | undefined,
  field: string,
  maxLength: number,
): string {
  if (value === undefined || value.trim() === '') {
    throw new BadRequestException(`${field} is required`);
  }
  if (value.length > maxLength) {
    throw new BadRequestException(`${field} is invalid`);
  }
  return value;
}

export function optionalText(
  value: string | undefined,
  field: string,
  maxLength: number,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > maxLength) {
    throw new BadRequestException(`${field} is invalid`);
  }
  return trimmed;
}

const OTP_PATTERN = /^\d{6}$/;

export function requireOtp(value: string | undefined): string {
  const otp = requireText(value, 'Verification code', 6);
  if (!OTP_PATTERN.test(otp)) {
    throw new BadRequestException('Verification code is invalid');
  }
  return otp;
}

export function requireCredential(value: string | undefined): string {
  return requireText(value, 'Credential', MAX_CREDENTIAL_LENGTH);
}

export function requireGoogleIdToken(value: string | undefined): string {
  return requireText(value, 'Google credential', MAX_ID_TOKEN_LENGTH);
}

export function requireFirebaseIdToken(value: string | undefined): string {
  return requireText(value, 'Phone credential', MAX_ID_TOKEN_LENGTH);
}

export function requireRegistrationId(value: string | undefined): string {
  return requireText(value, 'Registration id', 128);
}

export function requireChallengeId(value: string | undefined): string {
  return requireText(value, 'Challenge id', 128);
}

export function requireUserId(value: string | undefined): string {
  const userId = requireText(value, 'User id', 36);
  if (!USER_ID_PATTERN.test(userId)) {
    throw new BadRequestException('User id is invalid');
  }
  // As PostgreSQL returns it, so "is this the caller" is a plain comparison.
  return userId.toLowerCase();
}

export function requireCustomerIdentityId(value: string | undefined): string {
  const id = requireText(value, 'Customer identity id', 36);
  if (!USER_ID_PATTERN.test(id)) {
    throw new BadRequestException('Customer identity id is invalid');
  }
  return id.toLowerCase();
}

export function requireRoleCode(value: string | undefined): string {
  return requireText(value, 'Role code', MAX_CODE_LENGTH);
}

export function requirePermissionCode(value: string | undefined): string {
  return requireText(value, 'Permission code', MAX_CODE_LENGTH);
}

export function requireCodes(values: string[] | undefined): string[] {
  if (values === undefined || values.length === 0) {
    throw new BadRequestException('At least one code is required');
  }
  if (values.length > MAX_CODES) {
    throw new BadRequestException('Too many codes');
  }
  return values.map((value) => requireText(value, 'Code', MAX_CODE_LENGTH));
}
