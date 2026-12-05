export const RING_ITEM_VERSION_REPOSITORY = Symbol(
  'RING_ITEM_VERSION_REPOSITORY',
);

export type CreateFromCurrentOutcome =
  | {
      kind: 'CREATED' | 'ALREADY';
      orderId: string;
      ringItemId: string;
      versionId: string;
      versionNo: number;
      status: string;
      parentVersionId: string;
      previousStatus: string;
    }
  | { kind: 'NOT_FOUND' }
  | { kind: 'NOT_CURRENT' }
  | { kind: 'INVALID_BASE'; status: string };

export interface CreateFromCurrentInput {
  readonly ringItemId: string;
  readonly baseVersionId: string;
  readonly changeReason: string;
  readonly createdByUserId?: string;
  readonly isValidBase: (status: string) => boolean;
}

export interface RingItemVersionRepository {
  /**
   * Creates version N+1 as a DRAFT copy of the current version (fields and gemstones), marks the
   * base SUPERSEDED, makes the new one current and invalidates affected final quotes and
   * confirmations in the same transaction. A repeat returns the first new version (ALREADY).
   */
  createFromCurrent(
    input: CreateFromCurrentInput,
  ): Promise<CreateFromCurrentOutcome>;
}
