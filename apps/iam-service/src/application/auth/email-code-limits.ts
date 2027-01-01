import { HttpException, HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import {
  PURPOSE_EMAIL_VERIFICATION,
  type RedisPurposeTokenStore,
} from '../../persistence/redis/purpose-token.store';

export interface EmailCodeLimits {
  readonly cooldownSeconds: number;
  readonly rateMax: number;
  readonly rateWindowSeconds: number;
}

export function readEmailCodeLimits(config: ConfigService): EmailCodeLimits {
  return {
    cooldownSeconds: config.getOrThrow<number>(
      'iam.emailVerificationCooldownSeconds',
    ),
    rateMax: config.getOrThrow<number>('iam.emailRateLimitMax'),
    rateWindowSeconds: config.getOrThrow<number>(
      'iam.emailRateLimitWindowSeconds',
    ),
  };
}

/** Per email, shared by everything that sends a code to it, so nothing can flood an inbox. */
export async function enforceEmailCodeLimits(
  store: RedisPurposeTokenStore,
  limits: EmailCodeLimits,
  email: string,
): Promise<void> {
  const subject = createHash('sha256').update(email).digest('hex');
  const count = await store.incrementRate(
    PURPOSE_EMAIL_VERIFICATION,
    subject,
    limits.rateWindowSeconds,
  );
  if (
    count > limits.rateMax ||
    !(await store.acquireCooldown(
      PURPOSE_EMAIL_VERIFICATION,
      subject,
      limits.cooldownSeconds,
    ))
  ) {
    throw new HttpException(
      'Please try again later',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
