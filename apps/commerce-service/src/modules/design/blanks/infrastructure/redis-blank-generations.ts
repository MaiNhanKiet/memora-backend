import { Injectable } from '@nestjs/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { BlankGenerations } from '../application/blank-stores.port';
import type { BlankGeneration } from '../domain/blank-generation';
import { KEEP_SECONDS, readJson, withNewRev } from './redis-json';

/** Longer than a day, so an attempt that ends after midnight is given back to its own day. */
const DAY_KEY_SECONDS = 2 * 24 * 60 * 60;

/**
 * KEYS: attempt, count of the day. ARGV: the rev that was read or '', the limit of the day, the new
 * attempt, its seconds, the seconds of the count.
 */
const START_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if raw then
  local current = cjson.decode(raw)
  if current.state == 'RUNNING' or current.rev ~= ARGV[1] then return raw end
end
if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[2]) then
  return 'DAILY_LIMIT'
end
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], ARGV[5])
redis.call('SET', KEYS[1], ARGV[3], 'EX', ARGV[4])
return ARGV[3]
`;

/** KEYS: as above. ARGV: the rev that was read, the new value, its seconds, '1' to give back. */
const SAVE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw or cjson.decode(raw).rev ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
if ARGV[4] == '1' and tonumber(redis.call('GET', KEYS[2]) or '0') > 0 then
  redis.call('DECR', KEYS[2])
end
return 1
`;

@Injectable()
export class RedisBlankGenerations implements BlankGenerations {
  constructor(private readonly redis: RedisService) {}

  async find(designId: string): Promise<BlankGeneration | undefined> {
    return readJson<BlankGeneration>(
      await this.redis.run((client) => client.get(attemptKey(designId))),
    );
  }

  async startedOn(customerId: string, day: string): Promise<number> {
    const count = await this.redis.run((client) =>
      client.get(dayKey(customerId, day)),
    );
    return Number(count ?? 0);
  }

  async start(
    attempt: Omit<BlankGeneration, 'rev'>,
    readRev: string | undefined,
    dailyLimit: number,
  ): Promise<BlankGeneration | 'DAILY_LIMIT'> {
    const answer = (await this.redis.run((client) =>
      client.eval(
        START_SCRIPT,
        2,
        attemptKey(attempt.designId),
        dayKey(attempt.customerId, attempt.day),
        readRev ?? '',
        String(dailyLimit),
        JSON.stringify(withNewRev(attempt)),
        String(KEEP_SECONDS),
        String(DAY_KEY_SECONDS),
      ),
    )) as string;
    return answer === 'DAILY_LIMIT'
      ? answer
      : (JSON.parse(answer) as BlankGeneration);
  }

  async save(
    attempt: BlankGeneration,
    { giveBack }: { readonly giveBack: boolean } = { giveBack: false },
  ): Promise<BlankGeneration | undefined> {
    const next = withNewRev(attempt);
    const saved = await this.redis.run((client) =>
      client.eval(
        SAVE_SCRIPT,
        2,
        attemptKey(attempt.designId),
        dayKey(attempt.customerId, attempt.day),
        attempt.rev,
        JSON.stringify(next),
        String(KEEP_SECONDS),
        giveBack ? '1' : '0',
      ),
    );
    return saved === 1 ? next : undefined;
  }
}

function attemptKey(designId: string): string {
  return `commerce:blank-generation:${designId}`;
}

function dayKey(customerId: string, day: string): string {
  return `commerce:blank-daily:${customerId}:${day}`;
}
