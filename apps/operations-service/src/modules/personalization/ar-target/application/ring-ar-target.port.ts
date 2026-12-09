/**
 * Production asks Personalization to build the AR target of a ring item after its Work Order
 * is created (A6). Fire and forget: the call never throws and never blocks the Work Order.
 */
export interface RingArTargetRequest {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly templateVariantId: string;
}

export interface RingArTargetPort {
  /** Never rejects. Does nothing unless OPERATIONS_AR_TARGET_ENABLED is true. */
  createForRingItem(request: RingArTargetRequest): Promise<void>;
}

export const RING_AR_TARGET_PORT = Symbol('RING_AR_TARGET_PORT');

/** Records the target key on the ring item's memory card (Experience). */
export interface CardArTargetPort {
  readonly isConfigured: boolean;
  /** False when the ring item has no memory card yet. */
  setArTarget(ringItemId: string, targetPngKey: string): Promise<boolean>;
}

export const CARD_AR_TARGET_PORT = Symbol('CARD_AR_TARGET_PORT');
