import { Injectable } from '@nestjs/common';
import { isRecord } from '@app/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { DepositLinkStore } from '../application/deposit-link.store';
import type { PaymentLink } from '../application/payment-links.port';

@Injectable()
export class RedisDepositLinks implements DepositLinkStore {
  constructor(private readonly redis: RedisService) {}

  async get(paymentId: string): Promise<PaymentLink | undefined> {
    try {
      const stored = await this.redis.run((client) =>
        client.get(keyOf(paymentId)),
      );
      return stored === null ? undefined : readLink(JSON.parse(stored));
    } catch {
      // `RedisService` has logged it.
      return undefined;
    }
  }

  async put(
    paymentId: string,
    link: PaymentLink,
    expiresAt: Date,
  ): Promise<void> {
    const leftMs = expiresAt.getTime() - Date.now();
    if (leftMs <= 0) return;
    try {
      await this.redis.run((client) =>
        client.set(keyOf(paymentId), JSON.stringify(link), 'PX', leftMs),
      );
    } catch {
      // `RedisService` has logged it.
    }
  }
}

function keyOf(paymentId: string): string {
  return `ordering:deposit-link:${paymentId}`;
}

function readLink(value: unknown): PaymentLink | undefined {
  const { qrCode, checkoutUrl } = isRecord(value) ? value : {};
  return typeof qrCode === 'string' && typeof checkoutUrl === 'string'
    ? { qrCode, checkoutUrl }
    : undefined;
}
