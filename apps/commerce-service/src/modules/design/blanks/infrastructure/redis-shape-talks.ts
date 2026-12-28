import { Injectable } from '@nestjs/common';
import { RedisService } from '../../../../persistence/redis/redis.service';
import type { ShapeTalks } from '../application/blank-stores.port';
import type { ShapeTalk } from '../domain/shape-talk';
import { KEEP_SECONDS, readJson, withNewRev } from './redis-json';

/** KEYS: talk. ARGV: the rev that was read or '', the new value, seconds. */
const SAVE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
local rev = ''
if raw then rev = cjson.decode(raw).rev end
if rev ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1
`;

@Injectable()
export class RedisShapeTalks implements ShapeTalks {
  constructor(private readonly redis: RedisService) {}

  async find(designId: string): Promise<ShapeTalk | undefined> {
    return readJson<ShapeTalk>(
      await this.redis.run((client) => client.get(talkKey(designId))),
    );
  }

  async save(
    designId: string,
    talk: Omit<ShapeTalk, 'rev'>,
    readRev: string | undefined,
  ): Promise<boolean> {
    const saved = await this.redis.run((client) =>
      client.eval(
        SAVE_SCRIPT,
        1,
        talkKey(designId),
        readRev ?? '',
        JSON.stringify(withNewRev(talk)),
        String(KEEP_SECONDS),
      ),
    );
    return saved === 1;
  }
}

function talkKey(designId: string): string {
  return `commerce:shape-talk:${designId}`;
}
