import type { MemoryStatus } from '@app/contracts';
import type { StoredContent } from '../domain/memory-content';
import type { TemplateConfig, TemplateCopy } from '../domain/template-config';

export const MEMORY_REPOSITORY = Symbol('MEMORY_REPOSITORY');

export interface MemoryTemplateOf extends TemplateConfig {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly previewAssetId?: string;
}

export interface StoredMemory {
  readonly id: string;
  readonly ringItemId: string;
  readonly status: MemoryStatus;
  /** As it was when it was chosen; only the code and the preview are of today. */
  readonly template?: MemoryTemplateOf;
  /** It was changed since, and it can still be chosen. */
  readonly hasNewerTemplate: boolean;
  readonly content: StoredContent;
  /** The engraving of the ring is on the page. */
  readonly showsSignature: boolean;
  readonly pinHash?: string;
  readonly activatedAt?: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ContentChange {
  readonly memoryId: string;
  readonly actorUserId: string;
  /** Of the template and content this change was made from. */
  readonly expectedRevision: string;
  readonly templateId: string;
  /** The template was chosen just now, and the memory keeps it like this. */
  readonly templateCopy?: TemplateCopy;
  readonly content: Readonly<Record<string, string>>;
  /** Files that nothing outside of the memories uses. Those that leave this memory are given up. */
  readonly removableFileIds: readonly string[];
}

export type ContentSaved =
  | {
      readonly outcome: 'SAVED';
      readonly memory: StoredMemory;
      /** Their rows are gone; the objects are still stored. */
      readonly unusedFiles: readonly {
        readonly id: string;
        readonly storageKey: string;
      }[];
    }
  | {
      readonly outcome:
        | 'NOT_FOUND'
        | 'CHANGED'
        | 'DISABLED'
        | 'TEMPLATE_NOT_ACTIVE'
        /** A new file was deleted, or another memory has it. */
        | 'FILE_TAKEN';
    };

export interface MemoryRepository {
  find(memoryId: string): Promise<StoredMemory | undefined>;
  /** Newest first. */
  listByRings(
    ringItemIds: readonly string[],
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: StoredMemory[]; readonly total: number }>;
  /** Those a stranger with the PIN can open, the last changed first. */
  listShared(
    limit: number,
  ): Promise<{ readonly id: string; readonly ringItemId: string }[]>;
  /** One transaction with the memory locked. Of a DISABLED memory things can only be taken out. */
  saveContent(change: ContentChange): Promise<ContentSaved>;
  /** For files whose object could not be deleted: the rows say again that there is something. */
  keepFiles(assetIds: readonly string[]): Promise<void>;
  /** Undefined: it does not exist, or it is DISABLED, and nothing was written. */
  setSignature(
    memoryId: string,
    isVisible: boolean,
    actorUserId: string,
  ): Promise<StoredMemory | undefined>;
  /** Null removes it. Undefined: the memory is not ACTIVE, and nothing was written. */
  setPin(
    memoryId: string,
    pinHash: string | null,
    actorUserId: string,
  ): Promise<StoredMemory | undefined>;
}
