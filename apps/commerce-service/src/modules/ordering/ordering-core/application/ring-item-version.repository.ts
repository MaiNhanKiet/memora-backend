export const RING_ITEM_VERSION_REPOSITORY = Symbol(
  'RING_ITEM_VERSION_REPOSITORY',
);

export type CreateFromCurrentOutcome =
  | {
      kind: 'CREATED' | 'ALREADY';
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
   * base SUPERSEDED and makes the new one current, in one transaction with the ring item row
   * locked. A repeat after success returns the version created first (ALREADY).
   */
  createFromCurrent(
    input: CreateFromCurrentInput,
  ): Promise<CreateFromCurrentOutcome>;
}
