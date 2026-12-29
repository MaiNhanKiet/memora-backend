export const SHARING_STORE = Symbol('SHARING_STORE');

export type Try = { readonly left: number } | { readonly lockedForMs: number };

/**
 * The view sessions and the wrong tries, for all instances together. Every call rejects with 503 while it
 * cannot be read: without it nobody could be stopped from guessing.
 */
export interface SharingStore {
  /** Counts a try before the PIN is compared, so tries at once cannot pass the limit. */
  takeTry(key: string, max: number, lockMs: number): Promise<Try>;
  clearTries(key: string): Promise<void>;
  save(key: string, value: string, seconds: number): Promise<void>;
  read(key: string): Promise<string | undefined>;
}
