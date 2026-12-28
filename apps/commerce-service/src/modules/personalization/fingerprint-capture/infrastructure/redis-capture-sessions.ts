import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type Redis from 'ioredis';
import { PRINT_CAPTURE_REASONS } from '@app/contracts';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type {
  CaptureSessions,
  OpenOutcome,
} from '../application/capture-sessions.port';
import { CaptureRefusal } from '../domain/capture-refusal';
import { isOver, type CaptureSession } from '../domain/capture-session';

/** A finished session can be looked at, and its request repeated, for so long. */
const READABLE_MS = 24 * 60 * 60_000;
/** A print of an expired session may still be stored for as long as a claim lasts. */
const IMAGE_GRACE_MS = 5 * 60_000;
/** Each try means that somebody else changed the session, which can only happen a few times. */
const MAX_TRIES = 20;

/**
 * KEYS: request, device, order, session. ARGV: id, session, end of the session, end of the reading.
 * The keys of the device and of the order end with the session, so an expired one blocks nothing.
 */
const OPEN = `
  local earlier = redis.call('GET', KEYS[1])
  if earlier then return earlier end
  if redis.call('EXISTS', KEYS[2], KEYS[3]) > 0 then return 'BUSY' end
  redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[4])
  redis.call('SET', KEYS[2], ARGV[1], 'PX', ARGV[3])
  redis.call('SET', KEYS[3], ARGV[1], 'PX', ARGV[3])
  redis.call('SET', KEYS[4], ARGV[2], 'PX', ARGV[4])
  return 'OPENED'`;

/** KEYS: session, device, order. ARGV: session as it was read, the new one, id, 1 when it is over. */
const REPLACE = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
  if ARGV[4] == '1' then
    for index = 2, 3 do
      if redis.call('GET', KEYS[index]) == ARGV[3] then redis.call('DEL', KEYS[index]) end
    end
  end
  return 1`;

const sessionKey = (id: string) => `fingerprint:session:${id}`;
const requestKey = (id: string) => `fingerprint:request:${id}`;
const deviceKey = (code: string) => `fingerprint:device:${code}:session`;
const orderKey = (id: string) => `fingerprint:order:${id}:session`;
const imageKey = (assetId: string) => `fingerprint:image:${assetId}`;

/** Every change is one step inside Redis, so any number of instances may work on a session. */
@Injectable()
export class RedisCaptureSessions implements CaptureSessions {
  constructor(private readonly redis: RedisService) {}

  async open(session: CaptureSession): Promise<OpenOutcome> {
    const { id, requestId, deviceCode, orderId, createdAt, expiresAt } =
      session;
    const openMs = expiresAt - createdAt;
    const answer = await this.redis.run((client) =>
      client.eval(
        OPEN,
        4,
        requestKey(requestId),
        deviceKey(deviceCode),
        orderKey(orderId),
        sessionKey(id),
        id,
        JSON.stringify(session),
        openMs,
        openMs + READABLE_MS,
      ),
    );
    if (answer === 'OPENED' || answer === 'BUSY') return { kind: answer };
    const earlier = await this.find(String(answer));
    // The request key and its session end together: only a moment can be between them.
    return earlier ? { kind: 'REPEATED', session: earlier } : { kind: 'BUSY' };
  }

  async find(sessionId: string): Promise<CaptureSession | undefined> {
    const stored = await this.redis.run((client) =>
      client.get(sessionKey(sessionId)),
    );
    return read(stored);
  }

  findByRequest(requestId: string): Promise<CaptureSession | undefined> {
    return this.redis.run(async (client) => {
      const [session] = await sessionsAt(client, [requestKey(requestId)]);
      return session;
    });
  }

  async ofDevices(deviceCodes: readonly string[]): Promise<CaptureSession[]> {
    if (deviceCodes.length === 0) return [];
    const sessions = await this.redis.run((client) =>
      sessionsAt(client, deviceCodes.map(deviceKey)),
    );
    return sessions.filter((session) => !isOver(session));
  }

  async ofOrder(orderId: string): Promise<CaptureSession | undefined> {
    const [session] = await this.redis.run((client) =>
      sessionsAt(client, [orderKey(orderId)]),
    );
    return session && !isOver(session) ? session : undefined;
  }

  async change(
    sessionId: string,
    step: (session: CaptureSession) => CaptureSession | undefined,
  ): Promise<{ before: CaptureSession; after: CaptureSession }> {
    for (let tries = 0; tries < MAX_TRIES; tries += 1) {
      const stored = await this.redis.run((client) =>
        client.get(sessionKey(sessionId)),
      );
      const before = read(stored);
      if (stored === null || !before) {
        throw new CaptureRefusal(PRINT_CAPTURE_REASONS.SESSION_NOT_FOUND);
      }
      const after = step(before);
      if (!after || after === before) return { before, after: before };
      const isReplaced = await this.redis.run((client) =>
        client.eval(
          REPLACE,
          3,
          sessionKey(sessionId),
          deviceKey(before.deviceCode),
          orderKey(before.orderId),
          stored,
          JSON.stringify(after),
          sessionId,
          isOver(after) ? '1' : '0',
        ),
      );
      if (isReplaced === 1) return { before, after };
    }
    throw new ServiceUnavailableException('The session changes too often');
  }

  async keepImage(assetId: string, { expiresAt }: CaptureSession) {
    const leftMs = Math.max(0, expiresAt - Date.now()) + IMAGE_GRACE_MS;
    await this.redis.run((client) =>
      client.set(imageKey(assetId), '1', 'PX', leftMs),
    );
  }

  async lostImages(assetIds: readonly string[]): Promise<string[]> {
    if (assetIds.length === 0) return [];
    const kept = await this.redis.run((client) =>
      client.mget(assetIds.map(imageKey)),
    );
    return assetIds.filter((_, index) => kept[index] === null);
  }
}

/** The sessions whose ids are stored at these keys. */
async function sessionsAt(
  client: Redis,
  keys: readonly string[],
): Promise<CaptureSession[]> {
  const ids = (await client.mget([...keys])).filter((id) => id !== null);
  if (ids.length === 0) return [];
  const stored = await client.mget(ids.map(sessionKey));
  return stored.flatMap((value) => read(value) ?? []);
}

function read(stored: string | null): CaptureSession | undefined {
  return stored === null ? undefined : (JSON.parse(stored) as CaptureSession);
}
