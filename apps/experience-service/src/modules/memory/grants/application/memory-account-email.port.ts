export const MEMORY_ACCOUNT_EMAIL = Symbol('MEMORY_ACCOUNT_EMAIL');

export interface MemoryAccountEmail {
  /**
   * The account's email when IAM reports it ACTIVE with a verified email, otherwise undefined.
   * Lower-cased so it compares with the citext `grantee_email`.
   */
  verifiedEmail(userId: string): Promise<string | undefined>;
}
