import type {
  CatalogAssetLink,
  CatalogIssue,
  CatalogTemplate,
  CatalogTemplateDetail,
  CatalogVariant,
  CatalogVariantUsage,
} from '@app/contracts';
import type {
  RingConfiguration,
  StoneRules,
} from '../../../shared/ring-configuration';

export const RING_CATALOG_READER = Symbol('RING_CATALOG_READER');

type Audience = 'PUBLIC' | 'ADMIN';

export interface TemplateQuery {
  /** Code or name. */
  readonly search: string | undefined;
  /** Only for a customer. */
  readonly materialId: string | undefined;
  readonly ringSizeId: string | undefined;
  /** Only for the admin. */
  readonly isActive: boolean | undefined;
  readonly skip: number;
  readonly take: number;
}

export interface VariantQuery {
  readonly templateId: string;
  readonly materialId: string | undefined;
  readonly ringSizeId: string | undefined;
  readonly usage: CatalogVariantUsage | undefined;
  readonly skip: number;
  readonly take: number;
}

/** `links` are the links inside the answer, still without an address. */
interface Linked {
  readonly links: CatalogAssetLink[];
}

/**
 * The catalog as it is shown. For a customer: published templates and the variants whose material
 * and size are active too. The number of queries does not depend on the number of rows.
 */
export interface RingCatalogReader {
  listTemplates(
    query: TemplateQuery,
    audience: Audience,
  ): Promise<Linked & { items: CatalogTemplate[]; total: number }>;
  /** The admin also gets the variants, and in `publishIssues` what the database misses. */
  findTemplate(
    id: string,
    audience: Audience,
  ): Promise<(Linked & { detail: CatalogTemplateDetail }) | null>;
  /** `null`: the template is not published. */
  listPublicVariants(
    query: VariantQuery,
  ): Promise<(Linked & { items: CatalogVariant[]; total: number }) | null>;
  /** Admin form, in the order of `ids`. */
  variants(
    ids: readonly string[],
  ): Promise<Linked & { items: CatalogVariant[] }>;
  configuration(
    ringVariantId: string,
    gemstoneIds: readonly string[],
  ): Promise<RingConfiguration>;
  /** What the database misses to publish the template with these new values. */
  publishIssues(
    templateId: string,
    next: { galleryImages: number; stoneRules: StoneRules },
  ): Promise<CatalogIssue[]>;
}
