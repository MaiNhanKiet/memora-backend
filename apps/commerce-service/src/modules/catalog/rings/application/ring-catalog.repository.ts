import type {
  GeometrySchema,
  GeometrySpec,
  StoneRules,
  StoneRulesOverride,
} from '../../../shared/ring-configuration';

export const RING_CATALOG_REPOSITORY = Symbol('RING_CATALOG_REPOSITORY');

export interface TemplateValues {
  readonly name: string;
  readonly description: string | null;
  readonly galleryAssetIds: readonly string[];
  readonly glbAssetId: string;
  readonly geometrySchema: GeometrySchema;
  readonly stoneRules: StoneRules;
}

export interface StoredTemplate extends TemplateValues {
  readonly id: string;
  readonly isActive: boolean;
  readonly updatedAt: Date;
}

export interface VariantValues {
  readonly standardWeightG: number;
  /** `null`: the file of the template. */
  readonly glbAssetId: string | null;
  readonly geometrySpec: GeometrySpec;
  /** `null`: the rules of the template. */
  readonly stoneRulesOverride: StoneRulesOverride | null;
  readonly isActive: boolean;
}

export interface NewVariant extends VariantValues {
  readonly materialId: string;
  readonly ringSizeId: string;
  readonly sku: string;
}

export interface StoredVariant extends NewVariant {
  readonly id: string;
  readonly templateId: string;
  readonly updatedAt: Date;
}

export interface TemplateSave {
  /** As it was read. Another `updatedAt` in the database refuses the change. */
  readonly template: StoredTemplate;
  readonly changes: Partial<TemplateValues & { isActive: boolean }>;
  /** The active variants the new values were checked against. Another set refuses the change. */
  readonly checkedVariants: readonly StoredVariant[] | undefined;
  readonly actorUserId: string;
}

export interface VariantSave {
  readonly variant: StoredVariant;
  readonly changes: Partial<VariantValues>;
  /** Set when the geometry was checked again: the template must still be the one it was checked against. */
  readonly checkedAgainst: StoredTemplate | undefined;
}

/** `index` is the place in the batch. */
export class VariantDuplicateError extends Error {
  constructor(
    readonly duplicates: readonly { index: number; otherSku: string }[],
  ) {
    super('The same blank exists under another SKU');
  }
}

/** The template changed after the variants were checked against it. */
export class TemplateChangedError extends Error {}

/** Writes also throw the errors of `catalog-errors.ts`. */
export interface RingCatalogRepository {
  findTemplate(id: string): Promise<StoredTemplate | null>;
  findVariant(id: string): Promise<StoredVariant | null>;
  activeVariants(templateId: string): Promise<StoredVariant[]>;
  stoneTypeCodes(): Promise<ReadonlySet<string>>;
  /** The ids among these that are an active material or an active ring size. */
  activeChoices(ids: readonly string[]): Promise<ReadonlySet<string>>;
  takenSkus(skus: readonly string[]): Promise<ReadonlySet<string>>;
  /** Not published. Returns the id. */
  createTemplate(
    template: TemplateValues & { readonly code: string },
  ): Promise<string>;
  /** Publishing and taking off sale leave an audit event in the same transaction. */
  saveTemplate(save: TemplateSave): Promise<void>;
  /** All or nothing. Returns the ids in the order of `variants`. */
  createVariants(
    template: StoredTemplate,
    variants: readonly NewVariant[],
  ): Promise<string[]>;
  saveVariant(save: VariantSave): Promise<void>;
}
