import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RedisService } from './redis.service';

const KEY_PREFIX = 'iam:phone-proof:';

/**
 * Makes a phone proof single use. A request claims the proof before it changes anything and
 * releases it when nothing changed (consent still needed, phone in use, error).
 */
@Injectable()
export class RedisPhoneProofStore {
  constructor(private readonly redis: RedisService) {}

  /** False when the proof was used, or is being used by another request now. */
  async claim(proofId: string, ttlSeconds: number): Promise<boolean> {
    return guard(async () => {
      const result = await this.redis
        .getClient()
        .set(`${KEY_PREFIX}${proofId}`, '1', 'EX', ttlSeconds, 'NX');
      return result === 'OK';
    });
  }

  async release(proofId: string): Promise<void> {
    await guard(() => this.redis.getClient().del(`${KEY_PREFIX}${proofId}`));
  }
}

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch {
    throw new ServiceUnavailableException('Session store unavailable');
  }
}
