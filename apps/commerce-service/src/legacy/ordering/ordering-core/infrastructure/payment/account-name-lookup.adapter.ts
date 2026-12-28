import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type { AccountLookupConfig, PayosPayoutConfig } from '@app/config';
import {
  AccountLookupError,
  type AccountLookupStatus,
  type AccountNameLookup,
} from '../../application/refund-destination.ports';

const CASSO_TOKEN_URL = 'https://openapi.casso.vn/oauth/token';
const CASSO_LOOKUP_URL = 'https://openapi.casso.vn/paykit/v1/lookup';
const VIETQR_LOOKUP_URL = 'https://api.vietqr.io/v2/lookup';

function providerCode(value: unknown): string {
  return (
    typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : 'UNKNOWN'
  )
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 20);
}

/**
 * C3 (WP10): account holder lookup, Casso paykit (`paykit:lookup:read`) or legacy VietQR, only
 * after an explicit Manager preview. Keys never leave this adapter.
 */
@Injectable()
export class AccountNameLookupAdapter implements AccountNameLookup {
  private readonly logger = new Logger(AccountNameLookupAdapter.name);
  private readonly config: AccountLookupConfig;
  private readonly scope: string;
  private token?: { readonly value: string; readonly until: number };

  constructor(configService: ConfigService) {
    this.config = configService.get<PayosPayoutConfig>('commerce.payosPayout')
      ?.lookup ?? { state: 'NONE' };
    // Changes when the keys change, so older verifications stop matching.
    this.scope = createHash('sha256')
      .update(JSON.stringify(this.config))
      .digest('hex');
    if (this.config.state === 'MISCONFIGURED')
      this.logger.warn(
        `Account lookup is misconfigured (${this.config.reason}); PayOS refund payouts are blocked`,
      );
  }

  status(): AccountLookupStatus {
    switch (this.config.state) {
      case 'NONE':
        return { mode: 'MANUAL' };
      case 'MISCONFIGURED':
        return { mode: 'MISCONFIGURED' };
      default:
        return {
          mode: 'REQUIRED',
          provider: this.config.provider,
          scope: this.scope,
        };
    }
  }

  async lookup(bin: string, accountNumber: string): Promise<string> {
    const config = this.config;
    if (config.state !== 'READY')
      throw new AccountLookupError('LOOKUP_NOT_CONFIGURED');
    if (!/^\d{6}$/.test(bin) || !/^\d{6,19}$/.test(accountNumber))
      throw new AccountLookupError('LOOKUP_INVALID_ACCOUNT');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    let url: string;
    if (config.provider === 'CASSO') {
      url = CASSO_LOOKUP_URL;
      headers.Authorization = `Bearer ${await this.cassoToken(config)}`;
    } else {
      url = VIETQR_LOOKUP_URL;
      headers['x-client-id'] = config.clientId;
      headers['x-api-key'] = config.apiKey;
    }
    const body = (await this.fetchJson(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ bin: Number(bin), accountNumber }),
    })) as { code?: unknown; data?: { accountName?: unknown } };
    const name = body?.data?.accountName;
    if (String(body?.code) !== '00' || typeof name !== 'string' || !name.trim())
      throw new AccountLookupError(
        `LOOKUP_REJECTED_${providerCode(body?.code)}`,
      );
    return name.trim();
  }

  private async cassoToken(config: {
    readonly appId: string;
    readonly appSecret: string;
  }): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const body = (await this.fetchJson(CASSO_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_id: config.appId,
        app_secret: config.appSecret,
      }),
    })) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body?.access_token !== 'string' || !body.access_token)
      throw new AccountLookupError('LOOKUP_TOKEN_FAILED');
    const ttl =
      Math.min(600, Math.max(0, Number(body.expires_in ?? 600) - 30)) * 1000;
    this.token = { value: body.access_token, until: Date.now() + ttl };
    return body.access_token;
  }

  private async fetchJson(url: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(12_000),
        redirect: 'error',
      });
    } catch {
      throw new AccountLookupError('LOOKUP_UNREACHABLE');
    }
    if (!response.ok)
      throw new AccountLookupError(`LOOKUP_HTTP_${response.status}`);
    try {
      return await response.json();
    } catch {
      throw new AccountLookupError('LOOKUP_INVALID_RESPONSE');
    }
  }
}
