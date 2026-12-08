export const MEMORY_CONTENT_REPOSITORY = Symbol('MEMORY_CONTENT_REPOSITORY');

export interface MemoryContentRecord {
  readonly id: string;
  readonly memoryCardId: string;
  readonly contentType: string;
  readonly title?: string;
  readonly textContent?: string;
  readonly assetKey?: string;
  readonly sortOrder: number;
  readonly status: string;
  readonly layoutJson?: unknown;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ReplaceMemoryContentItemInput {
  readonly id?: string;
  readonly contentType: string;
  readonly title?: string;
  readonly textContent?: string;
  readonly assetKey?: string;
  readonly sortOrder: number;
  readonly layoutJson?: string;
  /** Defaults to ACTIVE. */
  readonly status?: 'ACTIVE' | 'HIDDEN';
}

export interface MemoryContentRepository {
  listContentsByCardId(cardId: string): Promise<readonly MemoryContentRecord[]>;
  readOwnerContents(
    cardId: string,
    customerIdentityId: string,
    pinHash?: string,
  ): Promise<MemoryContentSnapshot | undefined>;
  replaceContents(
    cardId: string,
    customerIdentityId: string,
    expectedRevision: string,
    items: readonly ReplaceMemoryContentItemInput[],
  ): Promise<MemoryContentSnapshot | undefined>;
}

export interface MemoryContentSnapshot {
  readonly revision: string;
  readonly items: readonly MemoryContentRecord[];
}
