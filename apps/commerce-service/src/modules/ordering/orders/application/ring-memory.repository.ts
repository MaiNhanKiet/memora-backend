export const RING_MEMORY_REPOSITORY = Symbol('RING_MEMORY_REPOSITORY');

export interface RingMemoryWish {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface RingMemoryRepository {
  /**
   * Writes down that the customer wants a Digital Memory for this ring. Nothing is written twice. Gives a
   * code of ORDER_REASONS, with nothing changed, when the ring cannot have one.
   */
  enable(wish: RingMemoryWish): Promise<string | undefined>;
}
