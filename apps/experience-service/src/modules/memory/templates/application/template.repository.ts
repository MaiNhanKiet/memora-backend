import type { MemorySlot } from '@app/contracts';
import type { MemoryTemplateOf } from '../../shared/application/memory.repository';

export const TEMPLATE_REPOSITORY = Symbol('TEMPLATE_REPOSITORY');

export interface StoredTemplate extends MemoryTemplateOf {
  readonly sortOrder: number;
  readonly isActive: boolean;
  /** How many memories have it. */
  readonly usageCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewTemplate {
  readonly code: string;
  readonly name: string;
  readonly textColor: string;
  readonly backgroundColor: string;
  readonly previewAssetId?: string;
  readonly slots: readonly MemorySlot[];
  readonly sortOrder: number;
}

/** Absent fields stay. */
export interface TemplateChange {
  readonly name?: string;
  readonly textColor?: string;
  readonly backgroundColor?: string;
  /** Null removes it. */
  readonly previewAssetId?: string | null;
  readonly slots?: readonly MemorySlot[];
  readonly sortOrder?: number;
  readonly isActive?: boolean;
}

export interface TemplateRepository {
  find(templateId: string): Promise<StoredTemplate | undefined>;
  /** In the order they are offered. `isActive` absent: all of them. */
  list(isActive?: boolean): Promise<StoredTemplate[]>;
  create(
    template: NewTemplate,
    actorUserId: string,
  ): Promise<StoredTemplate | 'CODE_EXISTS'>;
  update(
    templateId: string,
    change: TemplateChange,
    by: { readonly actorUserId: string; readonly expectedUpdatedAt: Date },
  ): Promise<StoredTemplate | 'NOT_FOUND' | 'STALE'>;
}
