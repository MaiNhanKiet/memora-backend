import type {
  GemstoneLayoutGroupValue,
  StoredGemstoneGroup,
} from './gemstone-layout';
import type { EngravingTemplateRow } from './engraving-spec';
import type { GlbIssue, GlbSlot, SlotNodePair } from './template-glb';

export const CATALOG_REPOSITORY = Symbol('CATALOG_REPOSITORY');

/** ACTIVE template with its ACTIVE variants (ACTIVE material) and ACTIVE compatible stones. */
export interface AdviceTemplateRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly stone_layout: string;
  readonly design_supported_personalization_packages: string[];
  readonly gemstone_groups: { id: string; is_required: boolean }[];
  readonly template_variants: {
    readonly id: string;
    readonly materials: {
      readonly code: string;
      readonly name: string;
      readonly material_family: string | null;
    };
    readonly template_compatibilities: {
      readonly gemstone_option_id: string;
      readonly gemstone_options: { readonly stone_type: string };
    }[];
  }[];
}

/** Code, name and status of a template, to resolve a name typed in the chat. */
export interface TemplateRefRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: string;
}

export interface PaginatedResult<T> {
  readonly rows: readonly T[];
  readonly total: number;
}

export interface FindTemplatesFilter {
  readonly skip: number;
  readonly take: number;
  readonly gender?: string;
  readonly search?: string;
  readonly status?: string;
  readonly includeInactive?: boolean;
}

export interface FindGemstonesFilter {
  readonly skip: number;
  readonly take: number;
  readonly stoneType?: string;
  readonly shape?: string;
  readonly isCertified?: boolean;
  readonly status?: string;
}

/** One gallery image as stored in ring_templates.gallery_images (asset key only, never a URL). */
export interface GalleryImageRecord {
  readonly id: string;
  readonly assetKey: string;
  readonly sortOrder: number;
  readonly isPrimary: boolean;
}

/** One slot of a pending GLB mapping (snapshot of the slot at upload time). */
export interface PendingGlbSlotRecord {
  readonly slotId: string;
  readonly slotCode: string;
  readonly groupCode: string;
  readonly slotIndex: number;
  readonly nodeName: string;
}

/** CAT-GLB01: ring_templates.pending_glb, the uploaded GLB waiting to be applied. */
export interface PendingGlbRecord {
  readonly revision: string;
  readonly assetKey: string;
  readonly sizeBytes: number;
  readonly isValid: boolean;
  readonly errors: readonly GlbIssue[];
  /** Node names of the GLB in document order (duplicates kept). */
  readonly nodeNames: readonly string[];
  readonly suggestedMapping: readonly PendingGlbSlotRecord[];
  readonly engraveSpec?: Record<string, unknown>;
  readonly uploadedByUserId: string;
  readonly uploadedAt: string;
}

export interface ApplyTemplateGlbInput {
  readonly assetKey: string;
  readonly slotNodes: readonly SlotNodePair[];
  /** Replaces engrave_spec_json (and the boundary / forbidden zones derived from it) when set. */
  readonly engraveSpec?: Record<string, unknown>;
  /** When set, the stored pending GLB must still have this revision (else GLB_PENDING_CHANGED). */
  readonly pendingRevision?: string;
  /**
   * Upload of a DRAFT template applied at once: the pending GLB it replaces, checked with the
   * upload rule (`pendingGlbReplaceConflict`) under the row lock.
   */
  readonly replacesPending?: { readonly expectedRevision?: string };
}

export interface RingTemplateRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  readonly glbAssetKey: string;
  readonly stoneLayout: string;
  readonly designSupportedPersonalizationPackages: readonly string[];
  readonly galleryImages: readonly GalleryImageRecord[];
  readonly status: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /** Bumped on each applied GLB; 1 when absent. */
  readonly mappingVersion?: number;
  readonly pendingGlb?: PendingGlbRecord;
  /** `engrave_spec_json` recorded from the applied GLB (ENGRAVE_SURFACE extras); null when none. */
  readonly engraveSpecJson?: unknown;
}

export interface MaterialRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly materialFamily?: string;
  readonly purityPercent?: number;
  readonly color?: string;
  readonly status: string;
  readonly updatedAt: Date;
}

export interface TemplateVariantRecord {
  readonly id: string;
  readonly ringTemplateId: string;
  readonly materialId: string;
  readonly standardSize: number;
  readonly maxUpDelta?: number;
  readonly maxDownDelta?: number;
  readonly resizeMethod?: string;
  readonly addedMetalAllowed: boolean;
  readonly localWallThicknessMm: number;
  readonly minRemainingWallThicknessMm: number;
  readonly maxSafeEngravingDepthMm: number;
  readonly status: string;
  readonly collectionCodes: readonly string[];
  readonly updatedAt: Date;
}

/** One sellable variant with its template, for the retail collection read model. */
export interface CollectionVariantRow {
  readonly variantId: string;
  readonly collectionCodes: readonly string[];
  readonly templateId: string;
  readonly templateCode: string;
  readonly templateName: string;
}

export interface GemstoneOptionRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly stoneType: string;
  readonly shape: string;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly colorGrade?: string;
  readonly clarityGrade?: string;
  readonly certifiedRequired: boolean;
  readonly status: string;
}

export interface GemstoneSlotRecord {
  readonly id: string;
  readonly slotIndex: number;
  readonly gemstoneGroupId: string;
  readonly glbNodeName: string;
  readonly isRequired: boolean;
}

export interface TemplateCompatibilityRecord {
  readonly templateVariantId: string;
  readonly gemstoneGroupId: string;
  readonly gemstoneOptionId: string;
}

export interface ResizePolicyVariantRecord extends TemplateVariantRecord {
  readonly templateName: string;
  readonly materialName: string;
}

export interface CreateTemplateInput {
  readonly code: string;
  readonly name: string;
  readonly description?: string;
  /** Empty when the template is created without a GLB. */
  readonly glbAssetKey: string;
  readonly stoneLayout: string;
  readonly designSupportedPersonalizationPackages: string[];
  readonly status: string;
  readonly createdByUserId?: string;
}

export interface UpdateTemplateInput {
  readonly name?: string;
  readonly description?: string;
  readonly stoneLayout?: string;
  readonly designSupportedPersonalizationPackages?: string[];
  readonly status?: string;
  /** When set, the update only applies if the template still has this updated_at (checked under a row lock). */
  readonly expectedUpdatedAt?: Date;
}

export interface CreateMaterialInput {
  readonly code: string;
  readonly name: string;
  readonly materialFamily?: string;
  readonly purityPercent?: number;
  readonly color?: string;
  readonly status: string;
}

export interface UpdateMaterialInput {
  readonly name?: string;
  readonly materialFamily?: string;
  readonly purityPercent?: number;
  readonly color?: string;
  readonly status?: string;
  /** When set, the update only applies if the material still has this updated_at. */
  readonly expectedUpdatedAt?: Date;
}

export interface CreateVariantInput {
  readonly ringTemplateId: string;
  readonly materialId: string;
  readonly standardSize: number;
  readonly maxUpDelta?: number;
  readonly maxDownDelta?: number;
  readonly resizeMethod?: string;
  readonly addedMetalAllowed: boolean;
  readonly localWallThicknessMm: number;
  readonly minRemainingWallThicknessMm: number;
  readonly maxSafeEngravingDepthMm: number;
  readonly status: string;
  readonly createdByUserId?: string;
  /** When set, the create only applies if the parent template still has this updated_at. */
  readonly expectedTemplateUpdatedAt?: Date;
}

export interface UpdateVariantInput {
  readonly standardSize?: number;
  readonly maxUpDelta?: number;
  readonly maxDownDelta?: number;
  readonly resizeMethod?: string;
  readonly addedMetalAllowed?: boolean;
  readonly localWallThicknessMm?: number;
  readonly minRemainingWallThicknessMm?: number;
  readonly maxSafeEngravingDepthMm?: number;
  readonly status?: string;
  /** When set, replaces the whole list (already validated, unique). */
  readonly collectionCodes?: string[];
  /** When set, the update only applies if the variant still has this updated_at. */
  readonly expectedUpdatedAt?: Date;
  /** When set, the update only applies if the parent template still has this updated_at. */
  readonly expectedTemplateUpdatedAt?: Date;
}

export interface CreateGemstoneOptionInput {
  readonly code: string;
  readonly name: string;
  readonly stoneType: string;
  readonly shape: string;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly colorGrade?: string;
  readonly clarityGrade?: string;
  readonly certifiedRequired: boolean;
  readonly status: string;
}

export interface CatalogRepository {
  /** Template of GetTemplateEngravingSpec, by template id or by one of its variants. */
  findTemplateForEngraving(input: {
    ringTemplateId?: string;
    templateVariantId?: string;
  }): Promise<EngravingTemplateRow | undefined>;
  findTemplateRefs(): Promise<TemplateRefRecord[]>;
  /** Candidates of SearchTemplatesForAdvice; filtering and pricing happen in the use case. */
  findAdviceCandidates(): Promise<AdviceTemplateRow[]>;

  findManyTemplates(
    filter: FindTemplatesFilter,
  ): Promise<PaginatedResult<RingTemplateRecord>>;
  findTemplateById(id: string): Promise<RingTemplateRecord | undefined>;
  findTemplateByCode(code: string): Promise<RingTemplateRecord | undefined>;
  createTemplate(data: CreateTemplateInput): Promise<RingTemplateRecord>;
  updateTemplate(
    id: string,
    data: UpdateTemplateInput,
  ): Promise<RingTemplateRecord>;
  /**
   * Replaces the whole gallery under a row lock. With expectedRevision it conflicts
   * (GALLERY_CHANGED:<revision>) when the stored gallery changed.
   */
  replaceTemplateGallery(
    id: string,
    images: readonly GalleryImageRecord[],
    expectedRevision?: string,
  ): Promise<RingTemplateRecord>;
  /** Gemstone slots of the template in any status, ordered by group sequence then slot index. */
  findTemplateGlbSlots(templateId: string): Promise<GlbSlot[]>;
  /**
   * Stores (or replaces) the pending GLB under a row lock; TEMPLATE_ARCHIVED when archived,
   * GLB_PENDING_CHANGED:<revision|NONE> when the stored pending GLB is not the one the upload
   * replaces (`pendingGlbReplaceConflict`).
   */
  savePendingGlb(
    id: string,
    pending: PendingGlbRecord,
    expectedPendingRevision?: string,
  ): Promise<RingTemplateRecord>;
  /**
   * In one transaction under a row lock: sets the GLB key, the slot node names and (when given)
   * the engraving spec, bumps mapping_version and clears the pending GLB. Conflicts with
   * TEMPLATE_ARCHIVED, GLB_PENDING_CHANGED:<revision> or GLB_SLOTS_CHANGED.
   */
  applyTemplateGlb(
    id: string,
    input: ApplyTemplateGlbInput,
  ): Promise<RingTemplateRecord>;
  /**
   * Variants a customer can buy: variant ACTIVE, material ACTIVE and an ACTIVE
   * ring-blank price version effective at `at` (same rule the estimate uses).
   */
  countSellableVariantsForTemplate(
    templateId: string,
    at: Date,
  ): Promise<number>;

  /**
   * Variants in a collection (or in any collection when `code` is omitted) that are on sale:
   * variant ACTIVE, template ACTIVE and material ACTIVE. Ordered by template name, then size.
   */
  findSellableCollectionVariants(
    code?: string,
  ): Promise<CollectionVariantRow[]>;

  findManyMaterials(status?: string): Promise<MaterialRecord[]>;
  findMaterialById(id: string): Promise<MaterialRecord | undefined>;
  findMaterialByCode(code: string): Promise<MaterialRecord | undefined>;
  createMaterial(data: CreateMaterialInput): Promise<MaterialRecord>;
  updateMaterial(
    id: string,
    data: UpdateMaterialInput,
  ): Promise<MaterialRecord>;

  findVariantsByTemplateId(
    templateId: string,
    materialId?: string,
    status?: string,
  ): Promise<TemplateVariantRecord[]>;
  /** Every variant of the template in any status, for the admin template detail. */
  findAllVariantsByTemplateId(
    templateId: string,
  ): Promise<TemplateVariantRecord[]>;
  findVariantByTemplateMaterialAndSize(
    templateId: string,
    materialId: string,
    standardSize: number,
  ): Promise<TemplateVariantRecord | undefined>;
  findTemplateVariantById(
    id: string,
  ): Promise<TemplateVariantRecord | undefined>;
  createVariant(data: CreateVariantInput): Promise<TemplateVariantRecord>;
  updateVariant(
    id: string,
    data: UpdateVariantInput,
  ): Promise<TemplateVariantRecord>;

  findManyGemstoneOptions(
    filter: FindGemstonesFilter,
  ): Promise<PaginatedResult<GemstoneOptionRecord>>;
  findGemstoneOptionByCode(
    code: string,
  ): Promise<GemstoneOptionRecord | undefined>;
  createGemstoneOption(
    data: CreateGemstoneOptionInput,
  ): Promise<GemstoneOptionRecord>;

  findGemstoneSlotsByTemplateId(
    templateId: string,
  ): Promise<GemstoneSlotRecord[]>;

  findCompatibilities(
    variantId: string,
    gemstoneOptionIds: string[],
  ): Promise<TemplateCompatibilityRecord[]>;
  findConfigurationCompatibilities(
    variantIds: readonly string[],
  ): Promise<
    (TemplateCompatibilityRecord & { option: GemstoneOptionRecord })[]
  >;
  /** Revision of every (variant, group) option set, keyed `${variantId}:${groupId}`; counts options of any status. */
  findCompatibilityRevisions(
    variantIds: readonly string[],
  ): Promise<Map<string, string>>;
  /** Raw option rows of the variants (any option status): what updateCompatibilities compares. */
  findCompatibilityRows(
    variantIds: readonly string[],
  ): Promise<TemplateCompatibilityRecord[]>;
  /** Template that owns a gemstone group, or undefined for an unknown group. */
  findGemstoneGroupTemplateId(
    gemstoneGroupId: string,
  ): Promise<string | undefined>;
  /** Code and required flag of a gemstone group (GEMSTONE_GROUP_REQUIRED rule). */
  findGemstoneGroup(
    gemstoneGroupId: string,
  ): Promise<{ code: string; isRequired: boolean } | undefined>;
  /** How many of the options are ACTIVE (unknown ids count as not ACTIVE). */
  countActiveGemstoneOptions(optionIds: readonly string[]): Promise<number>;
  /**
   * PS-01: codes of the template's required gemstone groups for which some ACTIVE variant has no
   * ACTIVE gemstone option allowed (the customer could not configure the ring). Empty when fine.
   */
  findRequiredGroupsWithoutStones(templateId: string): Promise<string[]>;
  /** CAT-LAYOUT: groups and slots of a template in any status. */
  findGemstoneLayout(templateId: string): Promise<StoredGemstoneGroup[]>;
  /**
   * CAT-LAYOUT: replaces the layout under a template row lock. 404 unknown template, 409
   * TEMPLATE_ARCHIVED, 409 GEMSTONE_LAYOUT_CHANGED:<revision> when expectedRevision is stale, 409
   * GEMSTONE_LAYOUT_LOCKED when an ACTIVE template changes more than glbNodeName, 409
   * GEMSTONE_SLOT_IN_USE when a removed slot is referenced by an order.
   */
  replaceGemstoneLayout(
    templateId: string,
    expectedRevision: string,
    groups: readonly GemstoneLayoutGroupValue[],
  ): Promise<StoredGemstoneGroup[]>;
  /** Replaces the option set; with expectedRevision it conflicts (COMPATIBILITY_CHANGED) when the stored set changed. */
  updateCompatibilities(
    templateVariantId: string,
    gemstoneGroupId: string,
    gemstoneOptionIds: string[],
    expectedRevision?: string,
  ): Promise<{ gemstoneOptionIds: string[]; revision: string }>;

  findResizePolicies(filter: {
    templateVariantId?: string;
    templateId?: string;
  }): Promise<ResizePolicyVariantRecord[]>;
}
