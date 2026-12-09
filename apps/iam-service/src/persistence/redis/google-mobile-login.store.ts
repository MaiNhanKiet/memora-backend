import { createHash } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RedisService } from './redis.service';

export const GOOGLE_MOBILE_ATTEMPT_TTL_SECONDS = 600;
export const GOOGLE_MOBILE_CODE_TTL_SECONDS = 60;

const ATTEMPT_PREFIX = 'iam:google-mobile:attempt:';
const CODE_PREFIX = 'iam:google-mobile:code:';

export type GoogleMobileAttemptStatus = 'PENDING' | 'CODE_ISSUED';

export type GoogleMobileAttempt = {
  challenge: string;
  createdAtMs: number;
  status: GoogleMobileAttemptStatus;
  /** App redirect target chosen at start (custom scheme); absent = App Link base. */
  redirectUri?: string;
};

export type GoogleMobileCode = {
  attemptId: string;
  userId: string;
  createdAtMs: number;
};

@Injectable()
export class RedisGoogleMobileLoginStore {
  constructor(private readonly redis: RedisService) {}

  async saveAttempt(
    attemptId: string,
    input: { challenge: string; redirectUri?: string },
    nowMs = Date.now(),
  ): Promise<void> {
    const value: GoogleMobileAttempt = {
      challenge: input.challenge,
      createdAtMs: nowMs,
      status: 'PENDING',
      ...(input.redirectUri === undefined
        ? {}
        : { redirectUri: input.redirectUri }),
    };
    await this.guard(() =>
      this.redis
        .getClient()
        .set(
          ATTEMPT_PREFIX + attemptId,
          JSON.stringify(value),
          'EX',
          GOOGLE_MOBILE_ATTEMPT_TTL_SECONDS,
        ),
    );
  }

  async readAttempt(attemptId: string): Promise<GoogleMobileAttempt | null> {
    const raw = await this.guard(() =>
      this.redis.getClient().get(ATTEMPT_PREFIX + attemptId),
    );
    return raw === null ? null : parseAttempt(raw);
  }

  /** Marks the attempt as having a code, keeping the original TTL. */
  async markCodeIssued(
    attemptId: string,
    attempt: GoogleMobileAttempt,
  ): Promise<void> {
    const value: GoogleMobileAttempt = { ...attempt, status: 'CODE_ISSUED' };
    await this.guard(() =>
      this.redis
        .getClient()
        .set(
          ATTEMPT_PREFIX + attemptId,
          JSON.stringify(value),
          'KEEPTTL',
          'XX',
        ),
    );
  }

  async deleteAttempt(attemptId: string): Promise<void> {
    await this.guard(() =>
      this.redis.getClient().del(ATTEMPT_PREFIX + attemptId),
    );
  }

  /** Keyed by sha256(code); the raw code is never stored or logged. */
  async saveCode(code: string, value: GoogleMobileCode): Promise<void> {
    await this.guard(() =>
      this.redis
        .getClient()
        .set(
          CODE_PREFIX + hashCode(code),
          JSON.stringify(value),
          'EX',
          GOOGLE_MOBILE_CODE_TTL_SECONDS,
        ),
    );
  }

  /** Atomic single use (GETDEL): of two concurrent callers only one wins. */
  async consumeCode(code: string): Promise<GoogleMobileCode | null> {
    const raw = await this.guard(() =>
      this.redis.getClient().getdel(CODE_PREFIX + hashCode(code)),
    );
    return raw === null ? null : parseCode(raw);
  }

  private async guard<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch {
      throw new ServiceUnavailableException('Session store unavailable');
    }
  }
}

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function parseAttempt(raw: string): GoogleMobileAttempt | null {
  const value = parseJson(raw);
  if (
    value === null ||
    typeof value.challenge !== 'string' ||
    value.challenge.length === 0 ||
    typeof value.createdAtMs !== 'number' ||
    (value.status !== 'PENDING' && value.status !== 'CODE_ISSUED')
  ) {
    return null;
  }
  return {
    challenge: value.challenge,
    createdAtMs: value.createdAtMs,
    status: value.status,
    ...(typeof value.redirectUri === 'string' && value.redirectUri.length > 0
      ? { redirectUri: value.redirectUri }
      : {}),
  };
}

function parseCode(raw: string): GoogleMobileCode | null {
  const value = parseJson(raw);
  if (
    value === null ||
    typeof value.attemptId !== 'string' ||
    value.attemptId.length === 0 ||
    typeof value.userId !== 'string' ||
    value.userId.length === 0 ||
    typeof value.createdAtMs !== 'number'
  ) {
    return null;
  }
  return {
    attemptId: value.attemptId,
    userId: value.userId,
    createdAtMs: value.createdAtMs,
  };
}

function parseJson(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
