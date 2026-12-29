import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { CLAIM_REASONS } from '@app/contracts';
import { RedisService } from '../../../../persistence/redis/redis.service';
import { outage } from '../../../shared/outage';
import { DAY_MS } from '../../../shared/reminder-days';
import type {
  CodeAnswer,
  KeptCode,
  PickupCodes,
} from '../application/pickup-codes.port';
import { newPickupCode } from '../domain/pickup-code';

/** Enough for typing errors, and nothing against 69 bits. */
const MAX_WRONG = 10;
const WRONG_MS = 15 * 60_000;

/**
 * `claim-pickup:{claim}` holds the code, so the page can show it again, and the key of its other half.
 * `claim-pickup-code:{hash}` holds the claim, so a scanner finds it. Both live equally long.
 *
 * KEYS: of the claim, of the new code. ARGV: the new code, the claim, how long it is kept, 1 for a new one.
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
 * long they count, the claim that has to be the one and is over then, or nothing.
 */
const FIND = `
  if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[1]) then
    return 'LOCKED'
  end
  local claim = redis.call('GET', KEYS[1])
  if claim and (ARGV[3] == '' or ARGV[3] == claim) then
    if ARGV[3] ~= '' then
      redis.call('DEL', KEYS[1], '${keyOfClaim('')}' .. claim)
    end
    return { claim }
  end
  if redis.call('INCR', KEYS[2]) == 1 then
    redis.call('PEXPIRE', KEYS[2], ARGV[2])
  end
  return 'WRONG'`;

@Injectable()
export class RedisPickupCodes implements PickupCodes {
  constructor(private readonly redis: RedisService) {}

  show(claimId: string, days: number, now: Date): Promise<KeptCode> {
    return this.keep(claimId, days, now, false);
  }

  renew(claimId: string, days: number, now: Date): Promise<KeptCode> {
    return this.keep(claimId, days, now, true);
  }

  check(code: string | undefined, staffUserId: string): Promise<CodeAnswer> {
    return this.find(code, staffUserId);
  }

  take(
    claimId: string,
    code: string | undefined,
    staffUserId: string,
  ): Promise<CodeAnswer> {
    return this.find(code, staffUserId, claimId);
  }

  private async keep(
    claimId: string,
    days: number,
    now: Date,
    isRenewed: boolean,
  ): Promise<KeptCode> {
    const made = newPickupCode();
    const [code, leftMs] = (await this.ask((client) =>
      client.eval(
        SHOW,
        2,
        keyOfClaim(claimId),
        keyOfCode(made),
        made,
        claimId,
        days * DAY_MS,
        isRenewed ? 1 : 0,
      ),
    )) as [string, number];
    return { code, expiresAt: new Date(now.getTime() + leftMs) };
  }

  private async find(
    code: string | undefined,
    staffUserId: string,
    claimId = '',
  ): Promise<CodeAnswer> {
    const answer = (await this.ask((client) =>
      client.eval(
        FIND,
        2,
        // Nothing is ever kept for an empty code.
        keyOfCode(code ?? ''),
        `claim-pickup-wrong:${staffUserId}`,
        MAX_WRONG,
        WRONG_MS,
        claimId,
      ),
    )) as 'LOCKED' | 'WRONG' | [string];
    return typeof answer === 'string'
      ? { kind: answer }
      : { kind: 'FOUND', claimId: answer[0] };
  }

  /** `RedisService` has logged what went wrong. */
  private async ask<T>(command: (client: Redis) => Promise<T>): Promise<T> {
    try {
      return await this.redis.run(command);
    } catch {
      throw outage(CLAIM_REASONS.PICKUP_CODE_UNAVAILABLE);
    }
  }
}

function keyOfClaim(claimId: string): string {
  return `claim-pickup:${claimId}`;
}

function keyOfCode(code: string): string {
  return `claim-pickup-code:${createHash('sha256').update(code).digest('hex')}`;
}
