import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import type { AccountLookupConfig, PayosPayoutConfig } from '@app/config';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import type { AccountNames } from '../application/bank-accounts.port';
import { fetchJson } from './fetch-json';

const CASSO_URL = 'https://openapi.casso.vn';
const TIMEOUT_MS = 12_000;
const TOKEN_KEPT_S = 600;

type Ready = Extract<AccountLookupConfig, { state: 'READY' }>;

/** Asks Casso or VietQR, whichever has keys. */
@Injectable()
export class BankAccountNames implements AccountNames {
  readonly mode: AccountNames['mode'];
  private readonly logger = new Logger(BankAccountNames.name);
  private readonly lookup: AccountLookupConfig;
  private readonly vietqrBaseUrl: string;
  private token?: { readonly value: string; readonly until: number };

  constructor(config: ConfigService) {
    const { lookup = { state: 'NONE' }, vietqrBaseUrl = '' } =
      config.get<PayosPayoutConfig>('commerce.payosPayout') ?? {};
    this.lookup = lookup;
    this.mode = lookup.state;
    this.vietqrBaseUrl = vietqrBaseUrl.replace(/\/+$/, '');
    if (lookup.state === 'MISCONFIGURED') this.logger.warn(lookup.reason);
  }

  async find(
    bankBin: string,
    accountNumber: string,
  ): Promise<string | undefined> {
    const { lookup } = this;
    if (lookup.state !== 'READY' || !/^\d{6,19}$/.test(accountNumber)) {
      return undefined;
    }
    try {
      const { url, headers } = await this.access(lookup);
      const { code, data } = await fetchJson(url, TIMEOUT_MS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ bin: Number(bankBin), accountNumber }),
      });
      const name = isRecord(data) ? data.accountName : undefined;
      if (code !== '00' || typeof name !== 'string') {
        throw new Error('The lookup refused');
      }
      return name.trim() || undefined;
    } catch (error: unknown) {
      this.logger.warn(
        `The name of an account is not known (${codeOf(error)})`,
      );
      return undefined;
    }
  }

  private async access(
    lookup: Ready,
  ): Promise<{ url: string; headers: Record<string, string> }> {
    if (lookup.provider === 'CASSO') {
      return {
        url: `${CASSO_URL}/paykit/v1/lookup`,
        headers: { Authorization: `Bearer ${await this.cassoToken(lookup)}` },
      };
    }
    return {
      url: `${this.vietqrBaseUrl}/v2/lookup`,
      headers: { 'x-client-id': lookup.clientId, 'x-api-key': lookup.apiKey },
    };
  }

  private async cassoToken({
    appId,
    appSecret,
  }: Extract<Ready, { provider: 'CASSO' }>): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const answer = await fetchJson(`${CASSO_URL}/oauth/token`, TIMEOUT_MS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    });
    const { access_token: value, expires_in: expiresIn } = answer;
    if (typeof value !== 'string' || !value) throw new Error('No token');
    const seconds = Math.min(
      TOKEN_KEPT_S,
      Number(expiresIn ?? TOKEN_KEPT_S) - 30,
    );
    this.token = { value, until: Date.now() + seconds * 1000 };
    return value;
  }
}
