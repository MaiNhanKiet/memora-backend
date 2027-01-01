import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { SHIPPER_TRIP_REASONS } from '@app/contracts';
import { RedisService } from '../../../../persistence/redis/redis.service';
import { outage } from '../../../shared/outage';
import { vietnamDayEnd } from '../../../shared/vietnam-day';
import type {
  CodeCheck,
  DeliveryCodes,
} from '../application/delivery-codes.port';

/** ARGV: a code for the case that there is none, how long it is kept. */
const SHOW = `
  if redis.call('EXISTS', KEYS[1]) == 0 then
    redis.call('HSET', KEYS[1], 'code', ARGV[1])
    redis.call('PEXPIRE', KEYS[1], ARGV[2])
  end
  if redis.call('HEXISTS', KEYS[1], 'locked') == 1 then return false end
  return redis.call('HGET', KEYS[1], 'code')`;

/** ARGV: the new code, how long it is kept. */
const RENEW = `
  redis.call('DEL', KEYS[1])
  redis.call('HSET', KEYS[1], 'code', ARGV[1])
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return 1`;

/** ARGV: what was typed, how many wrong ones there may be. A number is how many are left. */
const CHECK = `
  local code = redis.call('HGET', KEYS[1], 'code')
  if not code then return 'MISSING' end
  if redis.call('HEXISTS', KEYS[1], 'locked') == 1 then return 'LOCKED' end
  if code == ARGV[1] then return 'RIGHT' end
  local left = tonumber(ARGV[2]) - redis.call('HINCRBY', KEYS[1], 'wrong', 1)
  if left > 0 then return left end
  redis.call('HSET', KEYS[1], 'locked', 1)
  return 'LOCKED_NOW'`;

const keyOf = (deliveryId: string) => `delivery-code:${deliveryId}`;

@Injectable()
export class RedisDeliveryCodes implements DeliveryCodes {
  constructor(private readonly redis: RedisService) {}

  async show(deliveryId: string, now: Date): Promise<string | undefined> {
    const code = await this.ask((client) =>
      client.eval(SHOW, 1, keyOf(deliveryId), newCode(), lifeMs(now)),
    );
    return typeof code === 'string' ? code : undefined;
  }

  async renew(deliveryId: string, now: Date): Promise<void> {
    await this.ask((client) =>
      client.eval(RENEW, 1, keyOf(deliveryId), newCode(), lifeMs(now)),
    );
  }

  async check(
    deliveryId: string,
    code: string,
    maxTries: number,
  ): Promise<CodeCheck> {
    const answer = await this.ask((client) =>
      client.eval(CHECK, 1, keyOf(deliveryId), code, maxTries),
    );
    return typeof answer === 'number'
      ? { kind: 'WRONG', triesLeft: answer }
      : { kind: answer as Exclude<CodeCheck['kind'], 'WRONG'> };
  }

  async isLocked(deliveryId: string): Promise<boolean | undefined> {
    try {
      const found = await this.ask((client) =>
        client.hexists(keyOf(deliveryId), 'locked'),
      );
      return found === 1;
    } catch {
      return undefined;
    }
  }

  async drop(deliveryId: string): Promise<void> {
    try {
      await this.ask((client) => client.del(keyOf(deliveryId)));
    } catch {
      // It ends by itself.
    }
  }

  /** `RedisService` has logged what went wrong. */
  private async ask<T>(command: (client: Redis) => Promise<T>): Promise<T> {
    try {
      return await this.redis.run(command);
    } catch {
      throw outage(SHIPPER_TRIP_REASONS.CODES_UNAVAILABLE);
    }
  }
}

function newCode(): string {
  return String(randomInt(1_000_000)).padStart(6, '0');
}

/** Until the end of the next day: a trip can come back late. */
function lifeMs(now: Date): number {
  return vietnamDayEnd(now, 1).getTime() - now.getTime();
}
