import { Injectable } from '@nestjs/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { ReminderClaims } from '../application/reminder-claims.port';

/** A notice that got lost is tried again after this; one that arrived is not taken twice. */
const CLAIM_MS = 12 * 60 * 60 * 1000;

@Injectable()
export class RedisReminderClaims implements ReminderClaims {
  constructor(private readonly redis: RedisService) {}

  async take(eventKey: string): Promise<boolean> {
    const taken = await this.redis.run((client) =>
      client.set(
        `ordering:shortage-reminder:${eventKey}`,
        '1',
        'PX',
        CLAIM_MS,
        'NX',
      ),
    );
    return taken === 'OK';
  }
}
