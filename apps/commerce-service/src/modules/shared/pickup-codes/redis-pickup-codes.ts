import { createHash } from 'node:crypto';
import type Redis from 'ioredis';
import type { RedisService } from '../../../persistence/redis/redis.service';
import { outage } from '../outage';
import { DAY_MS } from '../reminder-days';
import { newPickupCode } from './pickup-code';
import type { CodeAnswer, KeptCode, PickupCodes } from './pickup-codes.port';

/** Enough for typing errors, and nothing against 69 bits. */
const MAX_WRONG = 10;
const WRONG_MS = 15 * 60_000;

/**
 * `{name}-pickup:{id}` holds the code, so the page can show it again, and the key of its other half.
 * `{name}-pickup-code:{hash}` holds the id, so a scanner finds it. Both live equally long.
 *
 * KEYS: of the id, of the new code. ARGV: the new code, the id, how long it is kept, 1 for a new one.
 */
const SHOW = `
  local known = redis.call('HMGET', KEYS[1], 'code', 'key')
  local left = redis.call('PTTL', KEYS[1])
  if known[1] and ARGV[4] == '0' and left > 0
    and redis.call('EXISTS', known[2]) == 1 then
    return { known[1], left }
  end
  if known[2] then redis.call('DEL', known[2]) end
  redis.call('DEL', KEYS[1])
  redis.call('HSET', KEYS[1], 'code', ARGV[1], 'key', KEYS[2])
  redis.call('PEXPIRE', KEYS[1], ARGV[3])
  redis.call('SET', KEYS[2], ARGV[2], 'PX', ARGV[3])
  return { ARGV[1], tonumber(ARGV[3]) }`;

/**
 * KEYS: of the code, of the wrong ones of this member of the staff. ARGV: how many of them there may be, how
 * long they count, the id that has to be the one and is over then, or nothing, how a key of an id starts.
 */
const FIND = `
  if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[1]) then
    return 'LOCKED'
  end
  local id = redis.call('GET', KEYS[1])
  if id and (ARGV[3] == '' or ARGV[3] == id) then
    if ARGV[3] ~= '' then redis.call('DEL', KEYS[1], ARGV[4] .. id) end
    return { id }
  end
  if redis.call('INCR', KEYS[2]) == 1 then
    redis.call('PEXPIRE', KEYS[2], ARGV[2])
  end
  return 'WRONG'`;

export class RedisPickupCodes implements PickupCodes {
  constructor(
    private readonly redis: RedisService,
    private readonly of: {
      /** The first word of its keys. */
      readonly name: 'claim' | 'order';
      /** The code of the 503. */
      readonly unavailable: string;
    },
  ) {}

  show(id: string, days: number, now: Date): Promise<KeptCode> {
    return this.keep(id, days, now, false);
  }

  renew(id: string, days: number, now: Date): Promise<KeptCode> {
    return this.keep(id, days, now, true);
  }

  check(code: string | undefined, staffUserId: string): Promise<CodeAnswer> {
    return this.find(code, staffUserId);
  }

  take(
    id: string,
    code: string | undefined,
    staffUserId: string,
  ): Promise<CodeAnswer> {
    return this.find(code, staffUserId, id);
  }

  private async keep(
    id: string,
    days: number,
    now: Date,
    isRenewed: boolean,
  ): Promise<KeptCode> {
    const made = newPickupCode();
    const [code, leftMs] = (await this.ask((client) =>
      client.eval(
        SHOW,
        2,
        this.keyOf(id),
        this.keyOfCode(made),
        made,
        id,
        days * DAY_MS,
        isRenewed ? 1 : 0,
      ),
    )) as [string, number];
    return { code, expiresAt: new Date(now.getTime() + leftMs) };
  }

  private async find(
    code: string | undefined,
    staffUserId: string,
    id = '',
  ): Promise<CodeAnswer> {
    const answer = (await this.ask((client) =>
      client.eval(
        FIND,
        2,
        // Nothing is ever kept for an empty code.
        this.keyOfCode(code ?? ''),
        `${this.of.name}-pickup-wrong:${staffUserId}`,
        MAX_WRONG,
        WRONG_MS,
        id,
        this.keyOf(''),
      ),
    )) as 'LOCKED' | 'WRONG' | [string];
    return typeof answer === 'string'
      ? { kind: answer }
      : { kind: 'FOUND', id: answer[0] };
  }

  /** `RedisService` has logged what went wrong. */
  private async ask<T>(command: (client: Redis) => Promise<T>): Promise<T> {
    try {
      return await this.redis.run(command);
    } catch {
      throw outage(this.of.unavailable);
    }
  }

  private keyOf(id: string): string {
    return `${this.of.name}-pickup:${id}`;
  }

  private keyOfCode(code: string): string {
    const hash = createHash('sha256').update(code).digest('hex');
    return `${this.of.name}-pickup-code:${hash}`;
  }
}
