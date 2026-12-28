/**
 * The JSON columns of `catalog.ring_templates` and `catalog.ring_variants`, with their stored
 * snake_case keys. Every write is validated by the parsers of this folder.
 */

export const ENGRAVING_TYPES = ['TEXT', 'SOUNDWAVE', 'FINGERPRINT'] as const;
export type EngravingType = (typeof ENGRAVING_TYPES)[number];

export interface GeometrySchema {
  ring_type: 'CLOSED' | 'OPEN';
  /** Zone code to the names of its measures, for example `BAND: ["width_mm"]`. */
  zones: Record<string, string[]>;
  parameters?: string[];
}

export interface StoneGroupRule {
  allowed_stone_types: string[];
  allowed_shapes: string[];
  min_quantity: number;
  max_quantity: number;
  /** ROUND stones. */
  min_diameter_mm?: number;
  max_diameter_mm?: number;
  /** Every other shape. */
  min_length_mm?: number;
  max_length_mm?: number;
  min_width_mm?: number;
  max_width_mm?: number;
  default_stone_type?: string;
}

/** Stone group code (MAIN, LEFT, SIDE…) to its rule. `{}`: a ring without stones. */
export type StoneRules = Record<string, StoneGroupRule>;
/** Only the fields that differ from the template (CAT-14). */
export type StoneRulesOverride = Record<string, Partial<StoneGroupRule>>;

export interface BlockedPair {
  groups: [string, string];
  /** Diameters that do not fit side by side: `[mm in groups[0], mm in groups[1]]`. */
  blocked_mm: [number, number][];
}

export interface EngravingZone {
  code: string;
  node: string;
  /** Absent: every engraving type. */
  types?: EngravingType[];
  /** The node is in this file instead of the GLB of the ring. */
  glb_asset_id?: string;
  ar_target?: boolean;
  mm_per_uv?: number;
  default?: {
    center_uv?: [number, number];
    size_mm?: [number, number];
    rotation_deg?: number;
  };
  size_limits_mm?: { min: number; max: number };
  size_mm?: [number, number];
  max_chars?: number;
  font?: string;
  text?: string;
}

export interface GeometrySpec {
  zones: Record<string, Record<string, number>>;
  parameters?: Record<string, number>;
  limits?: Record<string, Record<string, number>>;
  /** Stone group to the GLB nodes of its stones: one node is one stone. */
  stone_anchors?: Record<string, string[]>;
  slot_base_mm?: Record<string, number>;
  blocked_pairs?: BlockedPair[];
  engraving_zones?: EngravingZone[];
}

/** `CUSTOM`: a plain blank of a ring with stones, only a starting point for a Custom design. */
export type VariantUsage = 'PRESET' | 'CUSTOM';

/** What a customer chose. The body of `configurations/validate` and of `pricing/estimates`. */
export interface RingSelection {
  ringVariantId: string;
  stones: readonly {
    positionCode: string;
    gemstoneId: string;
    quantity: number;
  }[];
  engravings?: readonly { zoneCode: string; engravingType: string }[];
}

export interface ConfiguredVariant {
  variantId: string;
  sku: string;
  templateId: string;
  templateCode: string;
  templateName: string;
  materialId: string;
  materialName: string;
  ringSizeId: string;
  ringSizeCode: string;
  innerDiameterMm: number;
  /** Decimal text, ready for `materialAmount` and `PriceBook.blankPrice`. */
  standardWeightG: string;
  usage: VariantUsage;
  /** Template rules with the override of the variant merged in. */
  stoneRules: StoneRules;
  stoneAnchors: Readonly<Record<string, readonly string[]>>;
  blockedPairs: readonly BlockedPair[];
  engravingZones: readonly EngravingZone[];
  /** Zone code to `min_…` and `max_…` of the measures a Custom ring may change. */
  limits: Readonly<Record<string, Readonly<Record<string, number>>>>;
  isActive: boolean;
  isTemplateActive: boolean;
  isMaterialActive: boolean;
  isRingSizeActive: boolean;
}

export interface ConfiguredGemstone {
  gemstoneId: string;
  sku: string;
  name: string;
  gemstoneType: string;
  shape: string;
  lengthMm: number;
  widthMm: number;
  /** The SKU and its type are both active. */
  isActive: boolean;
}

export interface RingConfiguration {
  /** `null`: no variant has this id. */
  variant: ConfiguredVariant | null;
  /** By gemstone id. An id that does not exist is missing. */
  gemstones: ReadonlyMap<string, ConfiguredGemstone>;
}

export type ConfigurationIssueCode =
  | 'VARIANT_NOT_AVAILABLE'
  | 'VARIANT_CUSTOM_ONLY'
  | 'STONE_GROUP_UNKNOWN'
  | 'STONE_QUANTITY_INVALID'
  | 'GEMSTONE_NOT_AVAILABLE'
  | 'GEMSTONE_TYPE_NOT_ALLOWED'
  | 'GEMSTONE_SHAPE_NOT_ALLOWED'
  | 'GEMSTONE_SIZE_NOT_ALLOWED'
  | 'STONE_PAIR_BLOCKED'
  | 'ENGRAVING_ZONE_UNKNOWN'
  | 'ENGRAVING_TYPE_NOT_ALLOWED'
  | 'ENGRAVING_ZONE_REPEATED';

export interface ConfigurationIssue {
  code: ConfigurationIssueCode;
  /** Vietnamese, for the customer. */
  message: string;
  /** Path in the request body, for example `stones[0].gemstoneId`. */
  field: string;
}
