import type { MemoryStatus, RingMemoryState } from '@app/contracts';

export const RING_MEMORIES_REPOSITORY = Symbol('RING_MEMORIES_REPOSITORY');

/** Every change can come again and answers how many memories it changed. */
export interface RingMemoriesRepository {
  create(ringItemIds: readonly string[]): Promise<number>;
  /** Only those that are in one of `from`. */
  move(
    ringItemIds: readonly string[],
    from: readonly MemoryStatus[],
    to: 'ACTIVE' | 'DISABLED',
  ): Promise<number>;
  states(ringItemIds: readonly string[]): Promise<RingMemoryState[]>;
}
