import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RedisService } from './redis.service';
import { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS } from './registration-otp.store';

// All keys for the same account use one Redis Cluster slot.
function keyFor(userId: string, purpose: string) {
  return `iam:memory-pin-reset:{${userId}}:${purpose}`;
}

const ISSUE = `
  if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
  local count = tonumber(redis.call('GET', KEYS[3]) or '0')
  if count >= tonumber(ARGV[5]) then return 0 end
  if count == 0 then
    redis.call('SET', KEYS[3], '1', 'EX', ARGV[6])
  else
    redis.call('INCR', KEYS[3])
  end
  redis.call('SET', KEYS[2], '1', 'EX', ARGV[4])
  redis.call('SET', KEYS[1], cjson.encode({id = ARGV[1], hash = ARGV[2], attempts = 0}), 'EX', ARGV[3])
  return 1
`;

const CONSUME = `
  local value = redis.call('GET', KEYS[1])
  if not value then return 'invalid' end
  local record = cjson.decode(value)
  if record.id ~= ARGV[1] then return 'invalid' end
  if record.hash == ARGV[2] then
    redis.call('DEL', KEYS[1])
    return 'valid'
  end
  record.attempts = record.attempts + 1
  if record.attempts >= tonumber(ARGV[3]) then
    redis.call('DEL', KEYS[1])
    return 'locked'
  end
  redis.call('SET', KEYS[1], cjson.encode(record), 'KEEPTTL')
  return 'invalid'
`;

@Injectable()
export class RedisMemoryPinResetOtpStore {
  constructor(private readonly redis: RedisService) {}

  async issue(
    userId: string,
    challengeId: string,
    hash: string,
    cooldownSeconds: number,
    maxPerWindow: number,
    windowSeconds: number,
  ): Promise<boolean> {
    try {
      return (
        (await this.redis
          .getClient()
          .eval(
            ISSUE,
            3,
            keyFor(userId, 'challenge'),
            keyFor(userId, 'cooldown'),
            keyFor(userId, 'rate'),
            challengeId,
            hash,
            OTP_TTL_SECONDS,
            cooldownSeconds,
            maxPerWindow,
            windowSeconds,
          )) === 1
      );
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Memory PIN verification is unavailable',
        { cause },
      );
    }
  }

  async consume(userId: string, challengeId: string, hash: string) {
    try {
      return await this.redis
        .getClient()
        .eval(
          CONSUME,
          1,
          keyFor(userId, 'challenge'),
          challengeId,
          hash,
          OTP_MAX_ATTEMPTS,
        );
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Memory PIN verification is unavailable',
        { cause },
      );
    }
  }
}
