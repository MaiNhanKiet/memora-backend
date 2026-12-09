import type {
  CatalogCachedRead,
  CatalogReadCache,
} from '../application/catalog-read-cache.port';

/** Used when CACHE_REDIS_* is not configured: every read goes to the database. */
export class UncachedCatalogReads implements CatalogReadCache {
  read<T>(
    _name: CatalogCachedRead,
    _params: unknown,
    load: () => Promise<T>,
  ): Promise<T> {
    return load();
  }

  invalidate(): Promise<void> {
    return Promise.resolve();
  }
}
