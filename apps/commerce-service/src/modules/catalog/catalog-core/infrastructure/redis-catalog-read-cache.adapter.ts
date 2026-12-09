import { createHash, randomBytes } from 'node:crypto';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { RedisCacheService } from '@app/cache';
import type { CacheRedisEnv } from '@app/config';
import type {
  CatalogCachedRead,
  CatalogReadCache,
} from '../application/catalog-read-cache.port';

/** Safety net for changes that skip `invalidate` (SQL run by hand, cache down during a change). */
export const CATALOG_READ_TTL_SECONDS = 600;
/** Outlives every read it stamps; if it expires or is evicted, a new generation starts. */
const GENERATION_TTL_SECONDS = 7 * 24 * 60 * 60;
const GENERATION_KEY = 'generation';

/**
 * Catalog reads on the cache Redis (`CACHE_REDIS_*`, namespace `catalog`). Every key carries the
 * current generation; `invalidate` starts a new one, so old reads are never served again and
 * expire on their own (no KEYS/SCAN). A generation is a fresh random token, never a counter, so a
 * lost generation key cannot bring back reads from an older one.
 */
export class RedisCatalogReadCache
  implements CatalogReadCache, OnModuleInit, OnModuleDestroy
{
  constructor(private readonly cache: RedisCacheService) {}

  static fromEnv(env: CacheRedisEnv): RedisCatalogReadCache {
    return new RedisCatalogReadCache(
      new RedisCacheService({
        ...env,
        namespace: 'catalog',
        availability: 'optional',
      }),
    );
  }

  onModuleInit(): Promise<void> {
    return this.cache.onModuleInit();
  }

  onModuleDestroy(): Promise<void> {
    return this.cache.onModuleDestroy();
  }

  async read<T>(
    name: CatalogCachedRead,
    params: unknown,
    load: () => Promise<T>,
  ): Promise<T> {
    const key = `read:${await this.generation()}:${name}:${paramsHash(params)}`;
    const cached = await this.cache.get<T>(key);
    if (cached !== null) {
      return cached;
    }
    const value = await load();
    await this.cache.set(key, value, CATALOG_READ_TTL_SECONDS);
    return value;
  }

  async invalidate(): Promise<void> {
    await this.cache.set(
      GENERATION_KEY,
      newGeneration(),
      GENERATION_TTL_SECONDS,
    );
  }

  private async generation(): Promise<string> {
    const current = await this.cache.get<string>(GENERATION_KEY);
    if (current !== null) {
      return current;
    }
    const created = newGeneration();
    await this.cache.set(GENERATION_KEY, created, GENERATION_TTL_SECONDS);
    return created;
  }
}

function newGeneration(): string {
  return `${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
}

function paramsHash(params: unknown): string {
  return createHash('sha256')
    .update(canonicalJson(params))
    .digest('hex')
    .slice(0, 32);
}

/** JSON with sorted keys and without undefined fields, so equal requests hash alike. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
