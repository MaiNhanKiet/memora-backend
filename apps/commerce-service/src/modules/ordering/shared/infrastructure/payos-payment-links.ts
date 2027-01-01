import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import { ORDER_REASONS } from '@app/contracts';
import { orOutage, outage } from '../../../shared/outage';
import type {
  LinkState,
  PaidNotice,
  PaymentLink,
  PaymentLinks,
  Transfer,
} from '../application/payment-links.port';
import type { PaidLink, PayerTransfer } from '../domain/paid-link';
import { isCount, readMoment } from './payos-values';
import { isPayosSignature, payosSignature } from './payos-signature';

const TIMEOUT_MS = 5000;
const CHECKOUT_PAGE = 'https://pay.payos.vn/web/';

/**
 * Of a code PayOS does not know: HTTP 200, code 101, "Mã thanh toán không tồn tại". The code alone is
 * not documented, so the text must say it too. Anything else could still be a link.
 */
const UNKNOWN_CODE = '101';
const UNKNOWN_TEXT = /không tồn tại|not (exist|found)/i;

const STATUSES: ReadonlyMap<unknown, LinkState['status']> = new Map([
  ['PENDING', 'OPEN'],
  // Part of the amount came. The rest can still come.
  ['UNDERPAID', 'OPEN'],
  ['PROCESSING', 'BUSY'],
  ['PAID', 'PAID'],
  ['CANCELLED', 'CLOSED'],
  ['EXPIRED', 'CLOSED'],
  ['FAILED', 'CLOSED'],
]);

interface PayosConfig {
  readonly clientId: string;
  readonly apiKey: string;
  readonly checksumKey: string;
  readonly baseUrl: string;
}

type CreateRequest = Parameters<PaymentLinks['create']>[0];

/** Only codes are logged: an answer holds the QR and the bank account of the payer. */
@Injectable()
export class PayosPaymentLinks implements PaymentLinks {
  private readonly logger = new Logger(PayosPaymentLinks.name);

  constructor(private readonly config: ConfigService) {}

  requireConfigured(): void {
    this.settings();
  }

  create(request: CreateRequest): Promise<PaymentLink> {
    const { checksumKey } = this.settings();
    // What PayOS signs, and nothing else.
    const signed = {
      amount: Number(request.amountVnd),
      cancelUrl: request.cancelUrl,
      description: request.description,
      orderCode: Number(request.requestCode),
      returnUrl: request.returnUrl,
    };
    return this.guarded(async () => {
      const data = await this.call('', {
        ...signed,
        expiredAt: Math.floor(request.expiresAt.getTime() / 1000),
        signature: payosSignature(signed, checksumKey),
      });
      if (
        typeof data?.checkoutUrl !== 'string' ||
        typeof data.qrCode !== 'string'
      ) {
        throw new Error('PayOS made no link');
      }
      return { qrCode: data.qrCode, checkoutUrl: data.checkoutUrl };
    });
  }

  find(requestCode: string): Promise<LinkState | undefined> {
    return this.guarded(async () =>
      readState(requestCode, await this.call(`/${requestCode}`)),
    );
  }

  findPaid(requestCode: string): Promise<PaidLink | undefined> {
    return this.guarded(async () =>
      readPaidLink(requestCode, await this.call(`/${requestCode}`)),
    );
  }

  cancel(requestCode: string, reason: string): Promise<LinkState | undefined> {
    return this.guarded(async () =>
      readState(
        requestCode,
        await this.call(`/${requestCode}/cancel`, {
          cancellationReason: reason,
        }),
      ),
    );
  }

  readNotice(dataJson: string, signature: string): PaidNotice | undefined {
    const { checksumKey } = this.settings();
    const data = readObject(dataJson);
    if (!data || !isPayosSignature(data, checksumKey, signature)) {
      throw new BadRequestException(ORDER_REASONS.WEBHOOK_INVALID);
    }
    const { code, orderCode, amount } = data;
    if (code !== '00' || !isCount(orderCode) || !isCount(amount)) {
      return undefined;
    }
    return {
      requestCode: String(orderCode),
      amountVnd: BigInt(amount),
      ...readTransfer(data),
    };
  }

  /** Undefined: PayOS does not know this code. */
  private async call(
    path: string,
    body?: object,
  ): Promise<Record<string, unknown> | undefined> {
    const { baseUrl, clientId, apiKey } = this.settings();
    const response = await fetch(
      `${baseUrl.replace(/\/+$/, '')}/v2/payment-requests${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-client-id': clientId,
          'x-api-key': apiKey,
        },
        body: body && JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    const answer: unknown = await response.json();
    const { code, desc, data } = isRecord(answer) ? answer : {};
    if (code === '00' && isRecord(data)) return data;
    if (
      code === UNKNOWN_CODE &&
      typeof desc === 'string' &&
      UNKNOWN_TEXT.test(desc)
    ) {
      return undefined;
    }
    this.logger.warn(
      `PayOS refused (HTTP ${response.status}, code ${typeof code === 'string' ? code.slice(0, 8) : 'none'})`,
    );
    throw new Error('PayOS refused');
  }

  private guarded<T>(work: () => Promise<T>): Promise<T> {
    return orOutage(ORDER_REASONS.PAYMENT_UNAVAILABLE, this.logger, work);
  }

  private settings(): PayosConfig {
    const settings = this.config.get<PayosConfig>('commerce.payos');
    if (!settings) throw outage(ORDER_REASONS.PAYMENT_UNAVAILABLE);
    return settings;
  }
}

function readState(
  requestCode: string,
  data: Record<string, unknown> | undefined,
): LinkState | undefined {
  if (!data) return undefined;
  const status = STATUSES.get(data.status);
  const { id, orderCode, amountPaid } = data;
  if (
    !status ||
    typeof id !== 'string' ||
    String(orderCode) !== requestCode ||
    !isCount(amountPaid)
  ) {
    throw new Error('PayOS answered something else');
  }
  const transfers: unknown[] = Array.isArray(data.transactions)
    ? data.transactions
    : [];
  const [transfer] = transfers;
  return {
    status,
    checkoutUrl: `${CHECKOUT_PAGE}${encodeURIComponent(id)}`,
    paidVnd: BigInt(amountPaid),
    ...(transfers.length === 1 &&
      isRecord(transfer) && { transfer: readTransfer(transfer) }),
  };
}

function readPaidLink(
  requestCode: string,
  data: Record<string, unknown> | undefined,
): PaidLink | undefined {
  if (!data) return undefined;
  const { orderCode, amountPaid, transactions } = data;
  if (String(orderCode) !== requestCode || !isCount(amountPaid)) {
    throw new Error('PayOS answered something else');
  }
  const transfers: unknown[] = Array.isArray(transactions) ? transactions : [];
  return { paidVnd: BigInt(amountPaid), transfers: transfers.map(readPayer) };
}

function readPayer(value: unknown): PayerTransfer {
  const transfer = isRecord(value) ? value : {};
  const textOf = (key: string) => {
    const text = transfer[key];
    return typeof text === 'string' || typeof text === 'number'
      ? String(text)
      : undefined;
  };
  return {
    amountVnd: isCount(transfer.amount) ? BigInt(transfer.amount) : 0n,
    bankId: textOf('counterAccountBankId'),
    bankName: textOf('counterAccountBankName'),
    accountNumber: textOf('counterAccountNumber'),
    accountName: textOf('counterAccountName'),
  };
}

function readTransfer({
  reference,
  transactionDateTime,
}: Record<string, unknown>): Transfer {
  return {
    transactionCode:
      typeof reference === 'string' && reference !== '' ? reference : undefined,
    paidAt: readMoment(transactionDateTime),
  };
}

function readObject(json: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(json);
    return isRecord(value) && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
