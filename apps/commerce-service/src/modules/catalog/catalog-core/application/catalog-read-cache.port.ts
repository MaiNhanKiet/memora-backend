export const CATALOG_READ_CACHE = Symbol('CATALOG_READ_CACHE');

/** Public catalog reads that may be served from the cache. */
export type CatalogCachedRead =
  | 'templates'
  | 'template'
  | 'template-3d-assets'
  | 'configuration-options'
  | 'variants'
  | 'materials'
  | 'collections'
  | 'collection'
  | 'gemstone-options'
  | 'gemstone-slots'
  | 'resize-policies';

/**
 * Read-through cache for public catalog reads. It is not a source of truth: values must be
 * JSON-safe and must not carry live stock (`inStock` is computed on every request). When the
 * cache is unavailable, `read` falls back to `load`.
 */
export interface CatalogReadCache {
  /** Cached value of `name` for `params`, or the result of `load` (then stored). */
  read<T>(
    name: CatalogCachedRead,
    params: unknown,
    load: () => Promise<T>,
  ): Promise<T>;
  /** Drops every cached read. Call after a committed catalog change. */
  invalidate(): Promise<void>;
}
