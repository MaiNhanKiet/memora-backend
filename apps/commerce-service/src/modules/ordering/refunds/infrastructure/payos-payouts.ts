import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import type { PayosPayoutConfig } from '@app/config';
import { REFUND_REASONS } from '@app/contracts';
import { orOutage, outage } from '../../../shared/outage';
import { isCount, readMoment } from '../../shared/infrastructure/payos-values';
import type {
  PayoutAccountState,
  PayoutAnswer,
  PayoutOrder,
  Payouts,
} from '../application/payouts.port';
import { withoutAccountNumbers, type PayoutReport } from '../domain/payout';
import { last4 } from '../domain/refund-destination';
import {
  isPayosHeaderSignature,
  payosHeaderSignature,
} from './payos-header-signature';

/** PayOS may talk to the bank before it answers. */
const SEND_TIMEOUT_MS = 20_000;
const READ_TIMEOUT_MS = 10_000;
/** `payments.failure_reason` is read by people. */
const REASON_LENGTH = 300;

/** PayOS answered these without making a payout. After anything else there may be one. */
const NOT_MADE: ReadonlySet<number> = new Set([
  200, 400, 401, 403, 404, 422, 429,
]);
/** "Mã đã tồn tại": there is a payout with this reference. */
const DUPLICATE = '231';

type Json = Record<string, unknown>;

interface Call {
  readonly path: string;
  /** Absent: GET. */
  readonly body?: Json;
  readonly idempotencyKey?: string;
  readonly timeoutMs?: number;
  /** The only answer PayOS does not sign is the estimate. */
  readonly isUnsigned?: boolean;
}

class PayoutRefusal extends Error {
  constructor(
    readonly status: number,
    /** Of PayOS, absent when the answer was not its own. */
    readonly code?: string,
    readonly description?: string,
  ) {
    super('PayOS refused');
  }

  get isNotMade(): boolean {
    if (!NOT_MADE.has(this.status) || this.code === DUPLICATE) return false;
    return this.status !== 200 || (this.code ?? '00') !== '00';
  }
}

/** Only codes are logged: requests and answers hold the whole number of a bank account. */
@Injectable()
export class PayosPayouts implements Payouts {
  private readonly logger = new Logger(PayosPayouts.name);

  constructor(private readonly config: ConfigService) {}

  canSend(): boolean {
    const settings = this.settings();
    return settings?.enabled === true && settings.credentials !== undefined;
  }

  async send(order: PayoutOrder): Promise<PayoutAnswer> {
    try {
      const data = await this.call({
        path: '/',
        body: {
          referenceId: order.reference,
          amount: Number(order.amountVnd),
          description: order.description,
          toBin: order.bankBin,
          toAccountNumber: order.accountNumber,
        },
        idempotencyKey: order.idempotencyKey,
        timeoutMs: SEND_TIMEOUT_MS,
      });
      return { kind: 'ANSWERED', report: readReport(data) };
    } catch (error: unknown) {
      if (error instanceof PayoutRefusal && error.isNotMade) {
        return { kind: 'REJECTED', reason: reasonOf(error) };
      }
      this.logger.error(`No clear answer to a payout (${nameOf(error)})`);
      return { kind: 'UNKNOWN' };
    }
  }

  find({
    reference,
    payoutId,
  }: Parameters<Payouts['find']>[0]): Promise<PayoutReport | undefined> {
    return this.guarded(async () => {
      const known = payoutId && (await this.findById(payoutId));
      if (known) return known;
      const query = new URLSearchParams({
        referenceId: reference,
        limit: '10',
      });
      const { payouts } = await this.call({ path: `?${query.toString()}` });
      if (!Array.isArray(payouts)) throw new Error('PayOS gave no list');
      const reports = payouts.map(readReport);
      const report = reports.find((item) => item.reference === reference);
      // Payouts of others: PayOS did not look for ours, so nothing is known about it.
      if (!report && reports.length > 0)
        throw new Error('PayOS did not search');
      return report;
    });
  }

  account(): Promise<PayoutAccountState> {
    return this.guarded(async () => {
      const { balance, accountName, accountNumber } = await this.call({
        path: '-account/balance',
      });
      const [, balanceVnd] = /^(\d+)(?:\.\d+)?$/.exec(textOf(balance)) ?? [];
      if (balanceVnd === undefined) throw new Error('PayOS gave no balance');
      const digits = textOf(accountNumber).replace(/\D/g, '');
      return {
        balanceVnd: BigInt(balanceVnd),
        accountName: textOf(accountName) || undefined,
        accountLast4: digits.length >= 4 ? last4(digits) : undefined,
      };
    });
  }

  estimateFee({
    amountVnd,
    bankBin,
    accountNumber,
  }: Parameters<Payouts['estimateFee']>[0]): Promise<bigint> {
    return this.guarded(async () => {
      const referenceId = `quote_${randomUUID().replaceAll('-', '')}`;
      const { estimateCredit } = await this.call({
        path: '/estimate-credit',
        body: {
          referenceId,
          category: null,
          validateDestination: false,
          payouts: [
            {
              referenceId: `${referenceId}_1`,
              amount: Number(amountVnd),
              description: 'MEMORA FEE ESTIMATE',
              toBin: bankBin,
              toAccountNumber: accountNumber,
            },
          ],
        },
        isUnsigned: true,
      });
      if (!isCount(estimateCredit)) throw new Error('PayOS gave no estimate');
      return BigInt(estimateCredit);
    });
  }

  /** Undefined: PayOS does not know the id. The reference is asked for then. */
  private async findById(payoutId: string): Promise<PayoutReport | undefined> {
    try {
      const path = `/${encodeURIComponent(payoutId)}`;
      return readReport(await this.call({ path }));
    } catch (error: unknown) {
      if (error instanceof PayoutRefusal && error.status === 404) {
        return undefined;
      }
      throw error;
    }
  }

  private async call({
    path,
    body,
    idempotencyKey,
    timeoutMs = READ_TIMEOUT_MS,
    isUnsigned = false,
  }: Call): Promise<Json> {
    const { credentials, baseUrl = '' } = this.settings() ?? {};
    if (!credentials) throw outage(REFUND_REASONS.PAYOUT_UNAVAILABLE);
    const { clientId, apiKey, checksumKey } = credentials;
    const response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/v1/payouts${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          'x-client-id': clientId,
          'x-api-key': apiKey,
          ...(body && {
            'Content-Type': 'application/json',
            'x-signature': payosHeaderSignature(body, checksumKey),
          }),
          ...(idempotencyKey && { 'x-idempotency-key': idempotencyKey }),
        },
        body: body && JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    const answer = await readAnswer(response);
    const { code, desc, data } = answer;
    if (!response.ok || code !== '00' || !isRecord(data)) {
      const refusal = new PayoutRefusal(
        response.status,
        typeof code === 'string' ? code : undefined,
        typeof desc === 'string' ? desc : undefined,
      );
      this.logger.warn(
        `PayOS refused a call about payouts (${codeOf(refusal)})`,
      );
      throw refusal;
    }
    if (
      !isUnsigned &&
      !isPayosHeaderSignature(
        data,
        checksumKey,
        response.headers.get('x-signature'),
      )
    ) {
      throw new Error('PayOS did not sign its answer');
    }
    return data;
  }

  private guarded<T>(work: () => Promise<T>): Promise<T> {
    return orOutage(REFUND_REASONS.PAYOUT_UNAVAILABLE, this.logger, work);
  }

  private settings(): PayosPayoutConfig | undefined {
    return this.config.get<PayosPayoutConfig>('commerce.payosPayout');
  }
}

/** A refusal is one by its HTTP status too, so an answer that is no JSON matters only with 200. */
async function readAnswer(response: Response): Promise<Json> {
  try {
    const answer: unknown = await response.json();
    return isRecord(answer) ? answer : {};
  } catch (error: unknown) {
    if (response.ok) throw error;
    return {};
  }
}

function readReport(value: unknown): PayoutReport {
  const { id, referenceId, approvalState, transactions } = isRecord(value)
    ? value
    : {};
  if (typeof id !== 'string' || typeof referenceId !== 'string') {
    throw new Error('PayOS answered something else');
  }
  const transfers: unknown[] = Array.isArray(transactions) ? transactions : [];
  return {
    payoutId: id,
    reference: referenceId,
    approvalState: textOf(approvalState) || undefined,
    transfers: transfers.map((item) => {
      const transfer = isRecord(item) ? item : {};
      const { amount, errorCode, errorMessage } = transfer;
      return {
        reference: textOf(transfer.referenceId),
        amountVnd: isCount(amount) ? BigInt(amount) : 0n,
        state: textOf(transfer.state) || undefined,
        transactionCode: textOf(transfer.reference) || undefined,
        paidAt: readMoment(transfer.transactionDatetime),
        error: toReason([textOf(errorCode), textOf(errorMessage)]) || undefined,
      };
    }),
  };
}

function reasonOf(refusal: PayoutRefusal): string {
  return toReason([codeOf(refusal), refusal.description ?? '']);
}

function toReason(parts: readonly string[]): string {
  return withoutAccountNumbers(parts.filter(Boolean).join(': ')).slice(
    0,
    REASON_LENGTH,
  );
}

function codeOf({ code, status }: PayoutRefusal): string {
  return code && /^[A-Za-z0-9_-]{1,40}$/.test(code)
    ? `PAYOS_${code}`
    : `PAYOS_HTTP_${status}`;
}

function nameOf(error: unknown): string {
  if (error instanceof PayoutRefusal) return codeOf(error);
  return error instanceof Error ? error.name : 'unknown';
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
}
