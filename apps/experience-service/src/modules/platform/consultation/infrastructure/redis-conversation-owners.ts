import { Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import {
  ConversationOwners,
  type NewConversation,
} from '../application/consultation.ports';
import { consultationUnavailable } from '../application/consultation.errors';
import { ownerKey } from '../domain/consultation.types';
import { ConsultationRedis } from './consultation-redis';

/**
 * As long as a guest session lives in IAM (`GUEST_SESSION_ABSOLUTE_TTL_SECONDS`): 30 days from the
 * start of the conversation outlive the session it was started in.
 */
const TTL_SECONDS = 30 * 24 * 60 * 60;
const KEY_PREFIX = 'memora:experience:consultation:';
/** `{ owner, title? }`, owner is `u:<users.id>` or `g:<guest session id>`. */
const conversationKey = (id: string) => `${KEY_PREFIX}conversation:${id}`;
/** Set of the conversations started in one guest session. */
const guestKey = (sessionId: string) => `${KEY_PREFIX}guest:${sessionId}`;

/**
 * Gives the conversations of a session (KEYS[1]) that are still its own (ARGV[1]) to the user
 * (ARGV[2]). Answers the ids that belong to that user, also those of an earlier call that did not
 * finish.
 */
const CLAIM = `
local mine = {}
for _, id in ipairs(redis.call('SMEMBERS', KEYS[1])) do
  local key = ARGV[3] .. id
  local stored = redis.call('GET', key)
  if stored then
    local entry = cjson.decode(stored)
    if entry.owner == ARGV[1] then
      entry.owner = ARGV[2]
      redis.call('SET', key, cjson.encode(entry), 'KEEPTTL')
    end
    if entry.owner == ARGV[2] then table.insert(mine, id) end
  end
end
return mine`;

@Injectable()
export class RedisConversationOwners extends ConversationOwners {
  constructor(private readonly redis: ConsultationRedis) {
    super();
  }

  async remember(id: string, { owner, title }: NewConversation): Promise<void> {
    const entry = JSON.stringify({ owner: ownerKey(owner), title });
    await this.run(async (redis) => {
      const steps = redis
        .multi()
        .set(conversationKey(id), entry, 'EX', TTL_SECONDS);
      if (owner.kind === 'GUEST_SESSION') {
        const key = guestKey(owner.guestSessionId);
        steps.sadd(key, id).expire(key, TTL_SECONDS);
      }
      await steps.exec();
    });
  }

  async find(id: string): Promise<NewConversation | null> {
    const stored = await this.run((redis) => redis.get(conversationKey(id)));
    return stored === null ? null : readEntry(stored);
  }

  async ofGuest(guestSessionId: string): Promise<string[]> {
    return this.run(async (redis) => {
      const ids = await redis.smembers(guestKey(guestSessionId));
      if (ids.length === 0) return [];
      const entries = await redis.mget(ids.map(conversationKey));
      const own = ownerKey({ kind: 'GUEST_SESSION', guestSessionId });
      return ids.filter((_, index) => {
        const stored = entries[index];
        const owner = stored ? readEntry(stored)?.owner : undefined;
        return owner !== undefined && ownerKey(owner) === own;
      });
    });
  }

  async claim(guestSessionId: string, userId: string): Promise<string[]> {
    const ids = await this.run((redis) =>
      redis.eval(
        CLAIM,
        1,
        guestKey(guestSessionId),
        ownerKey({ kind: 'GUEST_SESSION', guestSessionId }),
        ownerKey({ kind: 'USER', userId }),
        conversationKey(''),
      ),
    );
    return ids as string[];
  }

  async forgetGuest(guestSessionId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.run((redis) => redis.srem(guestKey(guestSessionId), ...ids));
  }

  private async run<T>(command: (redis: Redis) => Promise<T>): Promise<T> {
    try {
      return await command(this.redis.client);
    } catch {
      throw consultationUnavailable();
    }
  }
}

function readEntry(stored: string): NewConversation | null {
  const { owner, title } = JSON.parse(stored) as {
    owner: string;
    title?: string;
  };
  const id = owner.slice(2);
  return {
    owner: owner.startsWith('u:')
      ? { kind: 'USER', userId: id }
      : { kind: 'GUEST_SESSION', guestSessionId: id },
    ...(title && { title }),
  };
}
