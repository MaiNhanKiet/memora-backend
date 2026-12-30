import { Injectable } from '@nestjs/common';
import { ConsultationRedis } from './consultation-redis';
import { CounterStore } from './consultation-rate-limiter';

@Injectable()
export class RedisCounterStore extends CounterStore {
  constructor(private readonly redis: ConsultationRedis) {
    super();
  }

  async increment(key: string, ttlSeconds: number): Promise<number> {
    const { client } = this.redis;
    const count = await client.incr(key);
    if (count === 1 || (await client.ttl(key)) < 0) {
      await client.expire(key, ttlSeconds);
    }
    return count;
  }
}
