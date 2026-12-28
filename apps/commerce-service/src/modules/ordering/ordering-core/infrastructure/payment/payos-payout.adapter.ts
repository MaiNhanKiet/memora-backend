import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { APIError, PayOS, type Payout } from '@payos/node';
import type { PayosPayoutConfig } from '@app/config';
import type { PayoutSnapshot } from '../../domain/refund-payout-status';
import {
  PayoutRejectedError,
  type PayoutBalance,
  type PayoutGateway,
  type PayoutRequest,
} from '../../application/payout.gateway';

const PAYOS_BASE_URL = 'https://api-merchant.payos.vn';
const PROVIDER_CODE = /^[A-Za-z0-9_-]{1,40}$/;
/** PayOS answered these without creating the payout. Anything else may have moved money. */
const REJECTION_STATUSES = new Set([200, 400, 401, 403, 404, 422, 429]);

export function toPayoutSnapshot(payout: Payout): PayoutSnapshot {
  return {
    id: payout.id,
    referenceId: payout.referenceId,
    approvalState: payout.approvalState,
    transactions: (payout.transactions ?? []).map((row) => ({
      referenceId: row.referenceId,
      amount: row.amount,
      state: row.state,
      reference: row.reference,
      toAccountName: row.toAccountName,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
    })),
  };
}

/** PayOS business or HTTP rejection of a create call (payout not created). */
export function payoutRejection(
  error: unknown,
): PayoutRejectedError | undefined {
  if (!(error instanceof APIError) || typeof error.status !== 'number')
    return undefined;
  if (!REJECTION_STATUSES.has(error.status)) return undefined;
  const code =
    typeof error.code === 'string' && PROVIDER_CODE.test(error.code)
      ? `PAYOS_${error.code}`
      : `PAYOS_HTTP_${error.status}`;
  return new PayoutRejectedError(code.slice(0, 60), error.status);
}

/**
 * C3 (WP10): PayOS Payout ("chi ho") through `@payos/node` v2, the only use of the SDK. Keys are
 * the PAYOS_PAYOUT_* set (separate from collection). No SDK retries: a create is never re-sent.
 */
@Injectable()
export class PayosPayoutAdapter implements PayoutGateway {
  private readonly logger = new Logger(PayosPayoutAdapter.name);
  private readonly client?: PayOS;
  readonly configured: boolean;
  readonly enabled: boolean;

  constructor(configService: ConfigService) {
    const config = configService.get<PayosPayoutConfig>('commerce.payosPayout');
    const credentials = config?.credentials;
    this.client = credentials
      ? new PayOS({
          clientId: credentials.clientId,
          apiKey: credentials.apiKey,
          checksumKey: credentials.checksumKey,
          partnerCode: null,
          baseURL: PAYOS_BASE_URL,
          maxRetries: 0,
          timeout: 20_000,
          logLevel: 'off',
        })
      : undefined;
    this.configured = Boolean(this.client);
    this.enabled = this.configured && config?.enabled === true;
    if (config?.enabled && !credentials)
      this.logger.warn(
        'PayOS payout is enabled but PAYOS_PAYOUT_* keys are incomplete; only the manual refund path is available',
      );
  }

  async balance(): Promise<PayoutBalance> {
    const info = await this.requireClient().payoutsAccount.balance();
    const raw = String(info.balance ?? '');
    if (!/^\d+(\.\d+)?$/.test(raw))
      throw new Error('PayOS returned an invalid payout balance');
    const digits = String(info.accountNumber ?? '').replace(/\D/g, '');
    return {
      balance: Number(raw),
      currency: info.currency || 'VND',
      ...(info.accountName && { accountName: info.accountName }),
      // The full account number never leaves the adapter.
      ...(digits.length >= 4 && { accountLast4: digits.slice(-4) }),
    };
  }

  async estimateFee(request: PayoutRequest): Promise<number> {
    const referenceId = `quote_${randomUUID().replace(/-/g, '')}`;
    // Quote only: one one-item batch, destination not validated, nothing is created.
    const result = await this.requireClient().payouts.estimateCredit({
      referenceId,
      category: null,
      validateDestination: false,
      payouts: [
        {
          referenceId: `${referenceId}_1`,
          amount: request.amount,
          description: 'MEMORA FEE ESTIMATE',
          toBin: request.toBin,
          toAccountNumber: request.toAccountNumber,
        },
      ],
    });
    const credit = result?.estimateCredit;
    if (
      typeof credit !== 'number' ||
      !Number.isSafeInteger(credit) ||
      credit < 0
    )
      throw new Error('PayOS returned an invalid fee estimate');
    return credit;
  }

  async create(
    request: PayoutRequest,
    idempotencyKey: string,
  ): Promise<PayoutSnapshot> {
    try {
      const payout = await this.requireClient().payouts.create(
        {
          referenceId: request.referenceId,
          amount: request.amount,
          description: request.description,
          toBin: request.toBin,
          toAccountNumber: request.toAccountNumber,
        },
        idempotencyKey,
      );
      return toPayoutSnapshot(payout);
    } catch (error: unknown) {
      throw payoutRejection(error) ?? error;
    }
  }

  async get(providerPayoutId: string): Promise<PayoutSnapshot> {
    return toPayoutSnapshot(
      await this.requireClient().payouts.get(providerPayoutId),
    );
  }

  async findByReference(
    referenceId: string,
  ): Promise<PayoutSnapshot | undefined> {
    const page = await this.requireClient().payouts.list({
      referenceId,
      limit: 10,
    });
    const found = page.data.find((row) => row.referenceId === referenceId);
    return found ? toPayoutSnapshot(found) : undefined;
  }

  private requireClient(): PayOS {
    if (!this.client)
      throw new ServiceUnavailableException('PayOS payout is not configured');
    return this.client;
  }
}
