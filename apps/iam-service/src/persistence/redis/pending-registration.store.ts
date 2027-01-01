import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { OTP_MAX_ATTEMPTS } from './otp.constants';
import { RedisService } from './redis.service';

/** A registration waiting for its email code. No `users` row exists yet. */
export type PendingRegistration = {
  email: string;
  fullName: string;
  /** Argon2id. */
  passwordHash: string;
  /** Normalized and unverified; absent when bound to a guest, who keeps their own phone. */
  phone?: string;
  /** GUEST user this registration upgrades. */
  guestUserId?: string;
};

type StoredRegistration = PendingRegistration & {
  codeHash: string;
  attempts: number;
};

const KEY_PREFIX = 'iam:registration:';

/** Keeps the wrong-code count: a new code does not give more guesses. */
const REPLACE_CODE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  return 0
end
local record = cjson.decode(raw)
record.codeHash = ARGV[1]
redis.call('SET', KEYS[1], cjson.encode(record), 'EX', ARGV[2])
return 1
`;

/** One script, so of two confirmations at once only one gets the record. */
export const CONSUME_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  return false
end
local record = cjson.decode(raw)
if record.codeHash == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return raw
end
record.attempts = record.attempts + 1
if record.attempts >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
else
  redis.call('SET', KEYS[1], cjson.encode(record), 'KEEPTTL')
end
return false
`;

/** Keys hold a hash of the registration id, never the id itself. */
@Injectable()
export class RedisPendingRegistrationStore {
  constructor(private readonly redis: RedisService) {}

  async save(
    idHash: string,
    registration: PendingRegistration,
    codeHash: string,
    ttlSeconds: number,
  ): Promise<void> {
    const record: StoredRegistration = {
      ...registration,
      codeHash,
      attempts: 0,
    };
    await guard(() =>
      this.redis
        .getClient()
        .set(keyOf(idHash), JSON.stringify(record), 'EX', ttlSeconds),
    );
  }

  /** Email the pending registration will be confirmed with, or null when there is none. */
  async findEmail(idHash: string): Promise<string | null> {
    const raw = await guard(() => this.redis.getClient().get(keyOf(idHash)));
    return raw === null ? null : (JSON.parse(raw) as StoredRegistration).email;
  }

  /** The old code stops working at once. False when the registration is gone. */
  async replaceCode(
    idHash: string,
    codeHash: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const replaced = await guard(() =>
      this.redis
        .getClient()
        .eval(
          REPLACE_CODE_SCRIPT,
          1,
          keyOf(idHash),
          codeHash,
          String(ttlSeconds),
        ),
    );
    return replaced === 1;
  }

  /**
   * Returns the registration once, for the right code, and deletes it. A wrong code counts;
   * the last allowed one deletes the registration too. Null in every other case.
   */
  async consume(
    idHash: string,
    codeHash: string,
  ): Promise<PendingRegistration | null> {
    const raw = await guard(() =>
      this.redis
        .getClient()
        .eval(
          CONSUME_SCRIPT,
          1,
          keyOf(idHash),
          codeHash,
          String(OTP_MAX_ATTEMPTS),
        ),
    );
    if (typeof raw !== 'string') {
      return null;
    }
    const { email, fullName, passwordHash, phone, guestUserId } = JSON.parse(
      raw,
    ) as StoredRegistration;
    return {
      email,
      fullName,
      passwordHash,
      ...(phone === undefined ? {} : { phone }),
      ...(guestUserId === undefined ? {} : { guestUserId }),
    };
  }

  async discard(idHash: string): Promise<void> {
    await guard(() => this.redis.getClient().del(keyOf(idHash)));
  }
}

function keyOf(idHash: string): string {
  return `${KEY_PREFIX}${idHash}`;
}

export async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch {
    throw new ServiceUnavailableException('Session store unavailable');
  }
}
