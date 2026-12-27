import { Prisma } from '../../../generated/prisma/client';

/** Unique constraints of `iam` that callers tell apart. Two are partial indexes (SQL only). */
export const IAM_UNIQUE = {
  VERIFIED_EMAIL: 'users_email_verified_uq',
  VERIFIED_PHONE: 'users_phone_verified_uq',
  GOOGLE_SUB: 'users_google_sub_key',
} as const;

/**
 * Name of the unique constraint a write violated, `''` when PostgreSQL did not name it, or
 * `undefined` for any other error. A partial index is not a Prisma `@unique`, so the name
 * comes from the driver error and not from `meta.target`.
 */
export function violatedUniqueConstraint(error: unknown): string | undefined {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return undefined;
  }
  const meta = error.meta as
    | {
        driverAdapterError?: {
          cause?: { constraint?: { index?: string } };
        };
      }
    | undefined;
  return meta?.driverAdapterError?.cause?.constraint?.index ?? '';
}

export function isUniqueViolation(error: unknown): boolean {
  return violatedUniqueConstraint(error) !== undefined;
}
