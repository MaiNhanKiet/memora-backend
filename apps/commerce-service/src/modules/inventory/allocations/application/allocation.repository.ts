import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';

export const ALLOCATION_REPOSITORY = Symbol('ALLOCATION_REPOSITORY');

/** A part of a ring and what covers it now. */
export interface StoredRingStock {
  readonly componentId: string;
  readonly ringItemId: string;
  readonly orderId: string;
  readonly sku: string;
  readonly name: string;
  readonly positionCode?: string;
  readonly quantity: number;
  readonly allocations: readonly {
    readonly allocationId: string;
    readonly lotId: string;
    readonly lotCode: string;
    readonly quantity: number;
    readonly status: 'RESERVED' | 'ISSUED';
  }[];
}

export interface AllocationChange {
  readonly part: StoredRingStock;
  readonly shortOrders: readonly ShortOrder[];
}

interface Change {
  readonly allocationId: string;
  readonly reason: string;
  readonly actorUserId: string;
  readonly now: Date;
}

/** Both throw a `Refusal` with a code of ALLOCATION_REASONS. */
export interface AllocationRepository {
  scrap(
    input: Change & { readonly quantity: number },
  ): Promise<AllocationChange>;
  /** `damagedQuantity`: of what is not issued yet, broken in the store room. */
  release(
    input: Change & { readonly damagedQuantity: number },
  ): Promise<AllocationChange>;
}
