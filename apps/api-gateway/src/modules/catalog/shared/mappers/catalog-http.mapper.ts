import { toSafeInt64 } from '@app/common';
import type {
  CatalogAssetLink,
  CatalogGemstone,
  CatalogGemstoneType,
  CatalogIssue,
  CatalogMaterial,
  CatalogMaterialRef,
  CatalogRingSize,
  CatalogTemplate,
  CatalogTemplateDetail,
  CatalogVariant,
} from '@app/contracts';
import type { JsonObject } from '../dto/catalog-fields';
import type {
  CatalogFileDto,
  CatalogGemstoneDto,
  CatalogGemstoneTypeDto,
  CatalogIssueDto,
  CatalogMaterialDto,
  CatalogMaterialRefDto,
  CatalogRingSizeDto,
  CatalogTemplateDetailDto,
  CatalogTemplateDto,
  CatalogVariantDto,
} from '../dto/catalog.response.dto';

// Fields are listed one by one: a field added to the RPC, for example a quantity for the admin,
// does not reach the public answer by itself.

export function toMaterialRefDto(
  ref: CatalogMaterialRef,
): CatalogMaterialRefDto {
  return {
    materialId: ref.materialId,
    code: ref.code,
    name: ref.name,
    renderColorHex: ref.renderColorHex,
  };
}

export function toMaterialDto(material: CatalogMaterial): CatalogMaterialDto {
  return {
    ...toMaterialRefDto(material),
    displayInfo: toJson(material.displayInfoJson),
    pricePerGramVnd: toVnd(material.pricePerGramVnd),
  };
}

export function toRingSizeDto(size: CatalogRingSize): CatalogRingSizeDto {
  return {
    ringSizeId: size.ringSizeId,
    code: size.code,
    innerDiameterMm: size.innerDiameterMm,
  };
}

export function toGemstoneTypeDto(
  type: CatalogGemstoneType,
): CatalogGemstoneTypeDto {
  return {
    code: type.code,
    name: type.name,
    displayInfo: toJson(type.displayInfoJson),
  };
}

export function toGemstoneDto(gemstone: CatalogGemstone): CatalogGemstoneDto {
  return {
    gemstoneId: gemstone.gemstoneId,
    sku: gemstone.sku,
    name: gemstone.name,
    gemstoneType: gemstone.gemstoneType,
    origin: gemstone.origin,
    shape: gemstone.shape,
    lengthMm: gemstone.lengthMm,
    widthMm: gemstone.widthMm,
    heightMm: gemstone.heightMm,
    color: gemstone.color,
    glb: gemstone.glb ? toFileDto(gemstone.glb) : null,
    unitPriceVnd: toVnd(gemstone.unitPriceVnd),
    inStock: gemstone.inStock ?? false,
  };
}

export function toVariantDto(variant: CatalogVariant): CatalogVariantDto {
  return {
    variantId: variant.variantId,
    templateId: variant.templateId,
    sku: variant.sku,
    usage: variant.usage,
    material: toMaterialRefDto(variant.material),
    ringSize: toRingSizeDto(variant.ringSize),
    standardWeightG: variant.standardWeightG,
    stoneCount: variant.stoneCount ?? 0,
    glb: toFileDto(variant.glb),
    geometrySpec: toJson(variant.geometrySpecJson),
    stoneRules: toJson(variant.stoneRulesJson),
    engravingFiles: (variant.engravingFiles ?? []).map(toFileDto),
    blankPriceVnd: toVnd(variant.blankPriceVnd),
    inStock: variant.inStock ?? false,
  };
}

export function toTemplateDto(template: CatalogTemplate): CatalogTemplateDto {
  return {
    templateId: template.templateId,
    code: template.code,
    name: template.name,
    description: template.description ?? null,
    coverImage: template.coverImage ? toFileDto(template.coverImage) : null,
    ringType: template.ringType,
    hasStones: template.hasStones ?? false,
    hasEngraving: template.hasEngraving ?? false,
    priceFromVnd: toVnd(template.priceFromVnd),
    inStock: template.inStock ?? false,
    materials: (template.materials ?? []).map(toMaterialRefDto),
  };
}

export function toTemplateDetailDto(
  detail: CatalogTemplateDetail,
): CatalogTemplateDetailDto {
  return {
    ...toTemplateDto(detail.template),
    gallery: (detail.gallery ?? []).map(toFileDto),
    glb: toFileDto(detail.glb),
    geometrySchema: toJson(detail.geometrySchemaJson),
    stoneRules: toJson(detail.stoneRulesJson),
    materials: (detail.materials ?? []).map(toMaterialDto),
    ringSizes: (detail.ringSizes ?? []).map(toRingSizeDto),
    gemstoneTypes: (detail.gemstoneTypes ?? []).map(toGemstoneTypeDto),
    gemstones: (detail.gemstones ?? []).map(toGemstoneDto),
  };
}

export function toIssueDto(issue: CatalogIssue): CatalogIssueDto {
  return {
    code: issue.code,
    message: issue.message,
    field: issue.field ?? null,
  };
}

/** The columns are checked when they are written, so they are always JSON objects. */
export function toJson(json: string): JsonObject {
  return JSON.parse(json) as JsonObject;
}

export function toFileDto(link: CatalogAssetLink): CatalogFileDto {
  return { assetId: link.assetId, url: link.url ?? null };
}

function toVnd(amount: string | undefined): number | null {
  return amount === undefined || amount === null ? null : toSafeInt64(amount);
}
