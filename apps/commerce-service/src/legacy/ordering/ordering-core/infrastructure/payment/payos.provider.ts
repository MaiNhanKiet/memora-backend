import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import type {
  PayosCreatePaymentLinkParams,
  PayosGateway,
  PayosLookupResult,
  PayosPaymentInfo,
  PayosPaymentLinkData,
  PayosPaymentTransfer,
  PayosWebhookPayload,
} from '../../application/payos.gateway';

/**
 * PayOS answers a lookup of an unknown payment code with HTTP 200 and code "101" and the
 * description "Mã thanh toán không tồn tại" (payos.vn API reference, "Lấy thông tin link thanh
 * toán"; the numeric code is not listed there and was confirmed from integrator reports). Both
 * the code and the description must match, anything else is treated as unavailable.
 */
const PAYOS_NOT_FOUND_CODE = '101';
const PAYOS_NOT_FOUND_DESC = /không tồn tại|khong ton tai|not (exist|found)/i;

export function isPayosPaymentLinkNotFound(body: {
  code?: unknown;
  desc?: unknown;
}): boolean {
  return (
    body.code === PAYOS_NOT_FOUND_CODE &&
    typeof body.desc === 'string' &&
    PAYOS_NOT_FOUND_DESC.test(body.desc)
  );
}

function optionalText(value: unknown, allowNumber = false): string | null {
  if (allowNumber && typeof value === 'number' && Number.isSafeInteger(value))
    return String(value);
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Normalizes the payer (counter account) fields of each transfer: PayOS can send the bank id as a
 * number and any field empty. An account number is only accepted as text (leading zeros). Nothing is inferred; a missing value stays null.
 */
export function withPayerFields(info: PayosPaymentInfo): PayosPaymentInfo {
  if (!Array.isArray(info.transactions)) return info;
  const transfers: unknown[] = info.transactions;
  return {
    ...info,
    transactions: transfers.map((transfer) => {
      const row =
        transfer && typeof transfer === 'object'
          ? (transfer as Record<string, unknown>)
          : {};
      return {
        ...(row as unknown as PayosPaymentTransfer),
        counterAccountBankId: optionalText(row.counterAccountBankId, true),
        counterAccountBankName: optionalText(row.counterAccountBankName),
        counterAccountName: optionalText(row.counterAccountName),
        counterAccountNumber: optionalText(row.counterAccountNumber),
      };
    }),
  };
}

interface PayosCredentials {
  readonly clientId: string;
  readonly apiKey: string;
  readonly checksumKey: string;
}

@Injectable()
export class PayosProvider implements PayosGateway {
  private readonly logger = new Logger(PayosProvider.name);
  private readonly credentials?: PayosCredentials;

  constructor(configService: ConfigService) {
    this.credentials = configService.get<PayosCredentials>('commerce.payos');
    if (!this.credentials) {
      this.logger.warn(
        'PayOS is unavailable because credentials are incomplete',
      );
    }
  }

  generateOrderCode(): number {
    // PayOS requires a positive integer <= 9007199254740991
    return (
      Math.floor(Date.now() / 1000) * 1000 + Math.floor(Math.random() * 1000)
    );
  }

  async createPaymentLink(
    params: PayosCreatePaymentLinkParams,
  ): Promise<PayosPaymentLinkData> {
    const credentials = this.requireCredentials();

    // Call live PayOS API using native fetch
    try {
      const description = (
        params.description || `MEMORA ${params.orderCode}`
      ).slice(0, 25);
      const signatureData = `amount=${params.amount}&cancelUrl=${params.cancelUrl}&description=${description}&orderCode=${params.orderCode}&returnUrl=${params.returnUrl}`;
      const signature = crypto
        .createHmac('sha256', credentials.checksumKey)
        .update(signatureData)
        .digest('hex');

      const body = {
        orderCode: params.orderCode,
        amount: params.amount,
        description,
        returnUrl: params.returnUrl,
        cancelUrl: params.cancelUrl,
        expiredAt: params.expiredAt,
        items: params.items || [],
        signature,
      };

      const response = await fetch(
        'https://api-merchant.payos.vn/v2/payment-requests',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-client-id': credentials.clientId,
            'x-api-key': credentials.apiKey,
          },
          body: JSON.stringify(body),
        },
      );

      const resData = (await response.json()) as {
        code: string;
        desc: string;
        data?: PayosPaymentLinkData;
      };

      if (resData.code !== '00' || !resData.data) {
        throw new Error('PayOS rejected the payment link request');
      }

      return resData.data;
    } catch (err) {
      this.logger.error(
        'Failed to create PayOS payment link via live API',
        err,
      );
      throw err;
    }
  }

  verifyWebhookSignature(payload: PayosWebhookPayload): boolean {
    const credentials = this.requireCredentials();

    const { data, signature } = payload;
    if (!data || !signature) {
      return false;
    }

    const formatValue = (val: unknown): string => {
      if (val === null || val === undefined) {
        return '';
      }
      if (typeof val === 'string') {
        return val;
      }
      if (typeof val === 'number' || typeof val === 'boolean') {
        return val.toString();
      }
      if (Array.isArray(val) || typeof val === 'object') {
        return JSON.stringify(val);
      }
      return '';
    };

    // PayOS sorted key signature calculation:
    // amount, cancelUrl (if any), description, orderCode, returnUrl, etc.
    const signString = Object.entries(data)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${formatValue(v)}`)
      .join('&');

    const expectedSignature = crypto
      .createHmac('sha256', credentials.checksumKey)
      .update(signString)
      .digest('hex');

    return signature === expectedSignature;
  }

  lookupPaymentLink(orderCode: number): Promise<PayosLookupResult> {
    return this.requestPaymentInformation(orderCode);
  }

  async getPaymentInformation(
    orderCode: number,
  ): Promise<PayosPaymentInfo | null> {
    const result = await this.requestPaymentInformation(orderCode);
    return result.outcome === 'FOUND' ? result.info : null;
  }

  async cancelPaymentLink(orderCode: number): Promise<PayosPaymentInfo | null> {
    const result = await this.requestPaymentInformation(
      orderCode,
      'Ring design changed',
    );
    return result.outcome === 'FOUND' ? result.info : null;
  }

  private async requestPaymentInformation(
    orderCode: number,
    cancellationReason?: string,
  ): Promise<PayosLookupResult> {
    const credentials = this.requireCredentials();
    const path = cancellationReason ? `${orderCode}/cancel` : String(orderCode);

    try {
      const response = await fetch(
        `https://api-merchant.payos.vn/v2/payment-requests/${path}`,
        {
          method: cancellationReason ? 'POST' : 'GET',
          signal: AbortSignal.timeout(5_000),
          headers: {
            'x-client-id': credentials.clientId,
            'x-api-key': credentials.apiKey,
            ...(cancellationReason && { 'Content-Type': 'application/json' }),
          },
          ...(cancellationReason && {
            body: JSON.stringify({ cancellationReason }),
          }),
        },
      );

      const resData = (await response.json()) as {
        code?: string;
        desc?: string;
        data?: PayosPaymentInfo;
      };

      if (resData.code === '00' && resData.data) {
        return { outcome: 'FOUND', info: withPayerFields(resData.data) };
      }
      if (isPayosPaymentLinkNotFound(resData)) {
        return { outcome: 'NOT_FOUND' };
      }
      return { outcome: 'UNAVAILABLE' };
    } catch (err) {
      this.logger.error(
        `Failed to ${cancellationReason ? 'cancel' : 'read'} PayOS link ${orderCode}`,
        err,
      );
      return { outcome: 'UNAVAILABLE' };
    }
  }

  private requireCredentials(): PayosCredentials {
    if (!this.credentials) {
      throw new ServiceUnavailableException('PayOS is not configured');
    }
    return this.credentials;
  }
}
