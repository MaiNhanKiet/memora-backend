import { Injectable } from '@nestjs/common';
import { isRecord } from '@app/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type {
  DeviceOutbox,
  OutboxMessage,
} from '../application/device-channel.port';
import type { DeviceMessage } from '../domain/device-message';

/** After the last message to a device. No session is that long. */
const KEEP_MS = 24 * 60 * 60_000;
/** A session has about ten messages. */
const MAX_MESSAGES = 200;

/**
 * KEYS: messages, last number. ARGV: message, end, limit. The number never goes back: when Redis lost
 * the last one, the clock is already past it, and a browser remembers where it was.
 */
const APPEND = `
  local last = tonumber(redis.call('GET', KEYS[2]) or '0')
  local seq = math.max(last + 1, tonumber(redis.call('TIME')[1]))
  redis.call('SET', KEYS[2], seq, 'PX', ARGV[2])
  redis.call('ZADD', KEYS[1], seq, seq .. ' ' .. ARGV[1])
  redis.call('ZREMRANGEBYRANK', KEYS[1], 0, -tonumber(ARGV[3]) - 1)
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
  return seq`;

const messagesKey = (code: string) => `fingerprint:device:${code}:messages`;
const lastKey = (code: string) => `fingerprint:device:${code}:last-message`;

@Injectable()
export class RedisDeviceOutbox implements DeviceOutbox {
  constructor(private readonly redis: RedisService) {}

  async append(
    deviceCode: string,
    { kind, payload }: DeviceMessage,
  ): Promise<void> {
    const message = JSON.stringify({
      kind,
      payloadJson: JSON.stringify(payload),
      createdAt: Date.now(),
    });
    await this.redis.run((client) =>
      client.eval(
        APPEND,
        2,
        messagesKey(deviceCode),
        lastKey(deviceCode),
        message,
        KEEP_MS,
        MAX_MESSAGES,
      ),
    );
  }

  async lastSeq(deviceCode: string): Promise<number> {
    const last = await this.redis.run((client) =>
      client.get(lastKey(deviceCode)),
    );
    return Number(last ?? 0);
  }

  async listAfter(
    deviceCode: string,
    seq: number,
    limit: number,
  ): Promise<OutboxMessage[]> {
    const stored = await this.redis.run((client) =>
      client.zrangebyscore(
        messagesKey(deviceCode),
        `(${seq}`,
        '+inf',
        'LIMIT',
        0,
        limit,
      ),
    );
    return stored.map(readMessage);
  }
}

function readMessage(stored: string): OutboxMessage {
  const space = stored.indexOf(' ');
  const message: unknown = JSON.parse(stored.slice(space + 1));
  if (!isRecord(message)) throw new Error('Not a device message');
  return {
    seq: Number(stored.slice(0, space)),
    ...(message as Omit<OutboxMessage, 'seq'>),
  };
}
