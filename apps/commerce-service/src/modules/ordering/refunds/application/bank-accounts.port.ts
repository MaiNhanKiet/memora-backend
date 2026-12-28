import type { Bank } from '../domain/refund-destination';

export const BANK_DIRECTORY = Symbol('BANK_DIRECTORY');
export const ACCOUNT_NAMES = Symbol('ACCOUNT_NAMES');

export interface BankDirectory {
  /** Undefined: the list cannot be read now. */
  list(): Promise<readonly Bank[] | undefined>;
}

/** Asks a bank for the name of an account. Optional. */
export interface AccountNames {
  /** NONE: a Manager confirms the name. MISCONFIGURED: nothing is sent until the settings are right. */
  readonly mode: 'NONE' | 'MISCONFIGURED' | 'READY';
  /** Undefined: no answer. */
  find(bankBin: string, accountNumber: string): Promise<string | undefined>;
}
