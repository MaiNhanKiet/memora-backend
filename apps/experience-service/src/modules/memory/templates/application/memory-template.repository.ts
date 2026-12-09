import type { MemoryTemplateStatus } from '@app/contracts';
import type {
  MemoryTemplateSampleSectionValue,
  MemoryTemplateThemeValue,
} from '../domain/memory-template.policy';

export const MEMORY_TEMPLATE_REPOSITORY = Symbol('MEMORY_TEMPLATE_REPOSITORY');

export interface MemoryTemplateRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  readonly status: MemoryTemplateStatus;
  readonly sortOrder: number;
  readonly theme: MemoryTemplateThemeValue;
  readonly sampleSections: readonly MemoryTemplateSampleSectionValue[];
  readonly previewAssetKey?: string;
  readonly backgroundAssetKey?: string;
  readonly createdByUserId: string;
  readonly updatedByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface MemoryTemplateWithUsageRecord extends MemoryTemplateRecord {
  /** Cards that reference the template, whatever their status. */
  readonly usageCount: number;
}

export interface NewMemoryTemplate {
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  readonly sortOrder: number;
  readonly theme: MemoryTemplateThemeValue;
  readonly sampleSections: readonly MemoryTemplateSampleSectionValue[];
  readonly previewAssetKey?: string;
  readonly backgroundAssetKey?: string;
  readonly actorUserId: string;
}

/** Absent fields stay unchanged; null clears a nullable column. */
export interface MemoryTemplatePatch {
  readonly name?: string;
  readonly description?: string | null;
  readonly sortOrder?: number;
  readonly theme?: MemoryTemplateThemeValue;
  readonly sampleSections?: readonly MemoryTemplateSampleSectionValue[];
  readonly previewAssetKey?: string | null;
  readonly backgroundAssetKey?: string | null;
  readonly status?: MemoryTemplateStatus;
}

export type CreateMemoryTemplateOutcome =
  | { readonly kind: 'created'; readonly template: MemoryTemplateRecord }
  | { readonly kind: 'code_exists' };

export type UpdateMemoryTemplateOutcome =
  | { readonly kind: 'updated'; readonly template: MemoryTemplateRecord }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'stale' };

export type DeleteMemoryTemplateOutcome =
  | { readonly kind: 'deleted' }
  | { readonly kind: 'deactivated'; readonly usageCount: number }
  | { readonly kind: 'not_found' };

export interface MemoryTemplateRepository {
  list(
    status?: MemoryTemplateStatus,
  ): Promise<readonly MemoryTemplateWithUsageRecord[]>;
  /** ACTIVE templates by sortOrder, then code. */
  listActive(): Promise<readonly MemoryTemplateRecord[]>;
  findById(id: string): Promise<MemoryTemplateRecord | undefined>;
  findByIds(ids: readonly string[]): Promise<readonly MemoryTemplateRecord[]>;
  countUsage(id: string): Promise<number>;
  create(input: NewMemoryTemplate): Promise<CreateMemoryTemplateOutcome>;
  /** Applies the patch only when updatedAt still equals expectedUpdatedAt. */
  update(
    id: string,
    expectedUpdatedAt: Date,
    patch: MemoryTemplatePatch,
    actorUserId: string,
  ): Promise<UpdateMemoryTemplateOutcome>;
  /** T9: a template referenced by a card becomes INACTIVE, an unused one is deleted. */
  deleteOrDeactivate(
    id: string,
    actorUserId: string,
  ): Promise<DeleteMemoryTemplateOutcome>;
}
