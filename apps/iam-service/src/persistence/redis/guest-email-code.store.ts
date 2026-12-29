import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { OTP_MAX_ATTEMPTS } from './otp.constants';
import { CONSUME_SCRIPT, guard } from './pending-registration.store';
import { RedisService } from './redis.service';

const KEY_PREFIX = 'iam:guest:email-code:';

/** Codes that wait for the person who has the inbox. Used once; the last wrong try deletes it too. */
@Injectable()
export class RedisGuestEmailCodeStore {
  constructor(private readonly redis: RedisService) {}

  async save(
    challengeId: string,
    challenge: { readonly email: string; readonly codeHash: string },
    ttlSeconds: number,
  ): Promise<void> {
    await guard(() =>
      this.redis
        .getClient()
        .set(
          keyOf(challengeId),
          JSON.stringify({ ...challenge, attempts: 0 }),
          'EX',
          ttlSeconds,
        ),
    );
  }

  /** The address that is proven now, or null for a wrong code or no challenge. */
  async consume(challengeId: string, codeHash: string): Promise<string | null> {
    const raw = await guard(() =>
      this.redis
        .getClient()
        .eval(
          CONSUME_SCRIPT,
          1,
          keyOf(challengeId),
          codeHash,
          String(OTP_MAX_ATTEMPTS),
        ),
    );
    return typeof raw === 'string'
      ? (JSON.parse(raw) as { email: string }).email
      : null;
  }

  async discard(challengeId: string): Promise<void> {
    await guard(() => this.redis.getClient().del(keyOf(challengeId)));
  }
}

function keyOf(challengeId: string): string {
  return `${KEY_PREFIX}${createHash('sha256').update(challengeId).digest('hex')}`;
}
