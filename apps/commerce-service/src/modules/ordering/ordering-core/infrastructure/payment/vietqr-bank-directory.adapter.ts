import { Injectable, Logger } from '@nestjs/common';
import type { BankDirectoryEntry } from '../../domain/refund-destination';
import type { BankDirectory } from '../../application/refund-destination.ports';

const DIRECTORY_URL = 'https://api.vietqr.io/v2/banks';
export const BANK_DIRECTORY_CACHE_MS = 24 * 60 * 60_000;
const RETRY_AFTER_MS = 30_000;

/** Validated rows of the public VietQR directory; a bad or duplicate BIN rejects all of it. */
export function parseBankDirectory(rows: unknown): BankDirectoryEntry[] {
  if (!Array.isArray(rows) || !rows.length)
    throw new Error('Empty VietQR bank directory');
  const bins = new Set<string>();
  return rows.map((value: unknown) => {
    const row =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : {};
    const bin =
      typeof row.bin === 'string' || typeof row.bin === 'number'
        ? String(row.bin).trim()
        : '';
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!/^\d{6}$/.test(bin) || bins.has(bin) || !name)
      throw new Error('Invalid or duplicate bank BIN');
    bins.add(bin);
    const text = (field: unknown) =>
      typeof field === 'string' ? field.trim() : '';
    return {
      bin,
      name,
      code: text(row.code),
      shortName: text(row.shortName) || text(row.short_name) || name,
      transferSupported: Number(row.transferSupported) === 1,
      lookupSupported: Number(row.lookupSupported) === 1,
    };
  });
}

/**
 * C3 (WP10): public VietQR bank directory (no key), kept in memory for 24 hours. When the API
 * fails only an unexpired copy is used; failures are retried at most every 30 seconds.
 */
@Injectable()
export class VietqrBankDirectoryAdapter implements BankDirectory {
  private readonly logger = new Logger(VietqrBankDirectoryAdapter.name);
  private snapshot?: {
    readonly fetchedAt: number;
    readonly banks: readonly BankDirectoryEntry[];
  };
  private inflight?: Promise<void>;
  private retryAfter = 0;

  async getBanks(): Promise<readonly BankDirectoryEntry[] | undefined> {
    if (this.fresh()) return this.snapshot?.banks;
    if (Date.now() < this.retryAfter) return undefined;
    this.inflight ??= this.refresh().finally(() => {
      this.inflight = undefined;
    });
    await this.inflight;
    return this.fresh() ? this.snapshot?.banks : undefined;
  }

  private fresh(): boolean {
    return (
      !!this.snapshot &&
      Date.now() - this.snapshot.fetchedAt < BANK_DIRECTORY_CACHE_MS
    );
  }

  private async refresh(): Promise<void> {
    try {
      const response = await fetch(DIRECTORY_URL, {
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`VietQR HTTP ${response.status}`);
      const body = (await response.json()) as {
        code?: unknown;
        data?: unknown;
      };
      if (String(body.code) !== '00')
        throw new Error('VietQR bank directory failed');
      this.snapshot = {
        fetchedAt: Date.now(),
        banks: parseBankDirectory(body.data),
      };
      this.retryAfter = 0;
    } catch (error: unknown) {
      this.retryAfter = Date.now() + RETRY_AFTER_MS;
      this.logger.warn({
        event: 'vietqr_bank_directory_unavailable',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }
}
