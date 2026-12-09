import type { BankDirectoryEntry } from '../domain/refund-destination';

/** C3 (WP10): public VietQR bank directory, cached for 24 hours. */
export const BANK_DIRECTORY = Symbol('BANK_DIRECTORY');

export interface BankDirectory {
  /** Current directory, or undefined when it cannot be read and no unexpired copy exists. */
  getBanks(): Promise<readonly BankDirectoryEntry[] | undefined>;
}

/** C3 (WP10): account holder lookup (Casso paykit or legacy VietQR) before a payout. */
export const ACCOUNT_NAME_LOOKUP = Symbol('ACCOUNT_NAME_LOOKUP');

export type AccountLookupStatus =
  /** Not configured: the Manager confirms the destination manually. */
  | { readonly mode: 'MANUAL' }
  /** Half-configured or both pairs set: payouts are blocked. */
  | { readonly mode: 'MISCONFIGURED' }
  /** Configured: a matching, unexpired lookup is mandatory. `scope` changes with the keys. */
  | {
      readonly mode: 'REQUIRED';
      readonly provider: string;
      readonly scope: string;
    };

export interface AccountNameLookup {
  status(): AccountLookupStatus;
  /** Account holder name. Throws `AccountLookupError` with a short code. */
  lookup(bin: string, accountNumber: string): Promise<string>;
}

export class AccountLookupError extends Error {
  constructor(readonly code: string) {
    super(`Account lookup failed: ${code}`);
    this.name = 'AccountLookupError';
  }
}
