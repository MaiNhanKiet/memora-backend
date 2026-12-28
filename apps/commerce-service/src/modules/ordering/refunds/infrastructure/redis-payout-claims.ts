import { Injectable } from '@nestjs/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { PayoutClaims } from '../application/payout-claims.port';

@Injectable()
export class RedisPayoutClaims implements PayoutClaims {
  constructor(private readonly redis: RedisService) {}

  async take(key: string, forMs: number): Promise<boolean> {
    const taken = await this.redis.run((client) =>
      client.set(`ordering:payout-sweep:${key}`, '1', 'PX', forMs, 'NX'),
    );
    return taken === 'OK';
  }
}
