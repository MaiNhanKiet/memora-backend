import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { namesMatch } from '../domain/refund-destination';
import {
  ACCOUNT_NAME_LOOKUP,
  type AccountLookupStatus,
  type AccountNameLookup,
} from './refund-destination.ports';

/** A lookup result is valid for five minutes (LIVE lab rule). */
export const LOOKUP_VALIDITY_MS = 5 * 60_000;

interface Verification {
  readonly refundTransactionId: string;
  readonly bin: string;
  readonly accountHash: string;
  readonly scope: string;
  readonly accountName: string;
  readonly expiresAt: number;
}

export interface LookupResult {
  readonly verificationId: string;
  readonly accountName: string;
  readonly expiresAt: Date;
}

function hashAccount(accountNumber: string): string {
  return createHash('sha256').update(accountNumber).digest('hex');
}

/**
 * Server-side account-name verifications for C3 payouts. Kept in memory (single Commerce process);
 * the account number is held only as a hash. A restart only means the Manager opens the preview
 * again.
 */
@Injectable()
export class AccountLookupVerifications {
  private readonly verifications = new Map<string, Verification>();

  constructor(
    @Inject(ACCOUNT_NAME_LOOKUP) private readonly lookup: AccountNameLookup,
  ) {}

  status(): AccountLookupStatus {
    return this.lookup.status();
  }

  /** Looks the account up (or reuses an unexpired result for the same destination). */
  async verify(
    refundTransactionId: string,
    bin: string,
    accountNumber: string,
    now = Date.now(),
  ): Promise<LookupResult> {
    const status = this.lookup.status();
    if (status.mode !== 'REQUIRED')
      throw new ConflictException('ACCOUNT_LOOKUP_NOT_CONFIGURED');
    this.prune(now);
    const accountHash = hashAccount(accountNumber);
    for (const [verificationId, entry] of this.verifications) {
      if (
        entry.refundTransactionId === refundTransactionId &&
        entry.bin === bin &&
        entry.accountHash === accountHash &&
        entry.scope === status.scope
      )
        return {
          verificationId,
          accountName: entry.accountName,
          expiresAt: new Date(entry.expiresAt),
        };
    }
    const accountName = await this.lookup.lookup(bin, accountNumber);
    const verificationId = randomUUID();
    const expiresAt = now + LOOKUP_VALIDITY_MS;
    this.verifications.set(verificationId, {
      refundTransactionId,
      bin,
      accountHash,
      scope: status.scope,
      accountName,
      expiresAt,
    });
    return { verificationId, accountName, expiresAt: new Date(expiresAt) };
  }

  /**
   * Name the payout may use. Configured lookup: a matching, unexpired verification of this exact
   * destination whose name equals the PayOS payer name. Not configured: undefined (the Manager
   * confirms manually). Half-configured: blocked.
   */
  require(
    verificationId: string | undefined,
    destination: {
      readonly refundTransactionId: string;
      readonly bin: string;
      readonly accountNumber: string;
      readonly payerName?: string;
    },
    now = Date.now(),
  ): string | undefined {
    const status = this.lookup.status();
    if (status.mode === 'MISCONFIGURED')
      throw new ConflictException('ACCOUNT_LOOKUP_MISCONFIGURED');
    if (status.mode === 'MANUAL') return undefined;
    this.prune(now);
    const entry = verificationId
      ? this.verifications.get(verificationId)
      : undefined;
    if (
      !entry ||
      entry.scope !== status.scope ||
      entry.refundTransactionId !== destination.refundTransactionId ||
      entry.bin !== destination.bin ||
      entry.accountHash !== hashAccount(destination.accountNumber)
    )
      throw new ConflictException('ACCOUNT_LOOKUP_REQUIRED');
    if (!namesMatch(entry.accountName, destination.payerName))
      throw new ConflictException('ACCOUNT_NAME_MISMATCH');
    return entry.accountName;
  }

  private prune(now: number) {
    for (const [id, entry] of this.verifications)
      if (entry.expiresAt <= now) this.verifications.delete(id);
  }
}
