import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { GuestCarts } from '../application/cart.store';
import type { PresetLine } from '../../../shared/cart-rings/cart-line';

/** A guest session lives at most this long (IAM). */
const CART_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Compares the moment the line was read at, writes it and renews the cart. */
const REPLACE_SCRIPT = `
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw or cjson.decode(raw).updatedAt ~= ARGV[2] then
  return 0
end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[4])
return 1
`;

const TAKE_SCRIPT = `
local lines = redis.call('HVALS', KEYS[1])
redis.call('DEL', KEYS[1])
return lines
`;

/** One hash per guest session: line id to its JSON. */
@Injectable()
export class RedisGuestCarts implements GuestCarts {
  private readonly logger = new Logger(RedisGuestCarts.name);

  constructor(private readonly redis: RedisService) {}

  async list(sessionId: string): Promise<PresetLine[]> {
    const lines = await this.redis.run((client) =>
      client.hvals(cartKey(sessionId)),
    );
    return this.parse(lines);
  }

  insert(sessionId: string, line: PresetLine): Promise<void> {
    return this.putBack(sessionId, [line]);
  }

  async replace(
    sessionId: string,
    line: PresetLine,
    readAt: Date,
  ): Promise<boolean> {
    const saved = await this.redis.run((client) =>
      client.eval(
        REPLACE_SCRIPT,
        1,
        cartKey(sessionId),
        line.id,
        readAt.toISOString(),
        JSON.stringify(line),
        String(CART_TTL_SECONDS),
      ),
    );
    return saved === 1;
  }

  async remove(sessionId: string, lineId: string): Promise<boolean> {
    const removed = await this.redis.run((client) =>
      client.hdel(cartKey(sessionId), lineId.toLowerCase()),
    );
    return removed > 0;
  }

  async take(sessionId: string): Promise<PresetLine[]> {
    const lines = await this.redis.run((client) =>
      client.eval(TAKE_SCRIPT, 1, cartKey(sessionId)),
    );
    return this.parse(lines as string[]);
  }

  async putBack(
    sessionId: string,
    lines: readonly PresetLine[],
  ): Promise<void> {
    const key = cartKey(sessionId);
    const fields = lines.flatMap((line) => [line.id, JSON.stringify(line)]);
    await this.redis.run((client) =>
      client
        .multi()
        .hset(key, ...fields)
        .expire(key, CART_TTL_SECONDS)
        .exec(),
    );
  }

  private parse(lines: readonly string[]): PresetLine[] {
    return lines
      .flatMap((raw) => {
        const line = parseLine(raw);
        if (line === null)
          this.logger.warn('A guest cart line is not readable');
        return line ?? [];
      })
      .sort(
        (a, b) =>
          a.createdAt.getTime() - b.createdAt.getTime() ||
          (a.id < b.id ? -1 : 1),
      );
  }
}

function cartKey(sessionId: string): string {
  return `commerce:guest-cart:${sessionId}`;
}

function parseLine(raw: string): PresetLine | null {
  try {
    const line = JSON.parse(raw) as PresetLine;
    const createdAt = new Date(line.createdAt);
    const updatedAt = new Date(line.updatedAt);
    if (!Array.isArray(line.stones) || Number.isNaN(createdAt.getTime())) {
      return null;
    }
    return { ...line, createdAt, updatedAt };
  } catch {
    return null;
  }
}
