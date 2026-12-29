import { Injectable } from '@nestjs/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { PaymentClaims } from '../application/payment-claims.port';

/** Longer than the calls to PayOS for one payment. A payment PayOS cannot answer is tried again then. */
const CLAIM_MS = 60_000;

@Injectable()
export class RedisPaymentClaims implements PaymentClaims {
  constructor(private readonly redis: RedisService) {}

  async take(paymentId: string): Promise<boolean> {
    const taken = await this.redis.run((client) =>
      client.set(
        `ordering:payment-sweep:${paymentId}`,
        '1',
        'PX',
        CLAIM_MS,
        'NX',
      ),
    );
    return taken === 'OK';
  }
}
