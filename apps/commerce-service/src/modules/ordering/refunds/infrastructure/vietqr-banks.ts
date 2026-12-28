import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import type { PayosPayoutConfig } from '@app/config';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import type { BankDirectory } from '../application/bank-accounts.port';
import type { Bank } from '../domain/refund-destination';
import { fetchJson } from './fetch-json';

const TIMEOUT_MS = 10_000;
const KEPT_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_MS = 30_000;

/** The public list of banks of VietQR. It hardly changes and is kept in memory for a day. */
@Injectable()
export class VietqrBanks implements BankDirectory {
  private readonly logger = new Logger(VietqrBanks.name);
  private banks?: readonly Bank[];
  private askAgainAt = 0;
  private asking?: Promise<void>;

  constructor(private readonly config: ConfigService) {}

  async list(): Promise<readonly Bank[] | undefined> {
    if (Date.now() >= this.askAgainAt) {
      this.asking ??= this.ask().finally(() => (this.asking = undefined));
      await this.asking;
    }
    return this.banks;
  }

  private async ask(): Promise<void> {
    try {
      const { vietqrBaseUrl = '' } =
        this.config.get<PayosPayoutConfig>('commerce.payosPayout') ?? {};
      const { code, data } = await fetchJson(
        `${vietqrBaseUrl.replace(/\/+$/, '')}/v2/banks`,
        TIMEOUT_MS,
      );
      if (code !== '00') throw new Error('VietQR refused');
      this.banks = readBanks(data);
      this.askAgainAt = Date.now() + KEPT_MS;
    } catch (error: unknown) {
      this.banks = undefined;
      this.askAgainAt = Date.now() + RETRY_AFTER_MS;
      this.logger.warn(`The list of banks cannot be read (${codeOf(error)})`);
    }
  }
}

/** One row that is wrong makes the whole list wrong: money is sent by it. */
export function readBanks(rows: unknown): Bank[] {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('No banks');
  const banks = rows.map(readBank);
  if (new Set(banks.map(({ bin }) => bin)).size !== banks.length) {
    throw new Error('A bank is listed twice');
  }
  return banks;
}

function readBank(value: unknown): Bank {
  const row = isRecord(value) ? value : {};
  const textOf = (key: string) => {
    const text = row[key];
    return typeof text === 'string' || typeof text === 'number'
      ? String(text).trim()
      : '';
  };
  const bin = textOf('bin');
  const name = textOf('name');
  if (!/^\d{6}$/.test(bin) || !name) throw new Error('Not a bank');
  return {
    bin,
    name,
    code: textOf('code'),
    shortName: textOf('shortName') || textOf('short_name') || name,
    hasLookup: textOf('lookupSupported') === '1',
  };
}
