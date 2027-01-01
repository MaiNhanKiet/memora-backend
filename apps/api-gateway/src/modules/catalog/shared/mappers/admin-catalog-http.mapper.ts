import type {
  CatalogGemstone,
  CatalogGemstoneType,
  CatalogMaterial,
  CatalogRowState,
  CatalogTemplate,
  CatalogTemplateDetail,
  CatalogVariant,
} from '@app/contracts';
import type {
  AdminCatalogGemstoneDto,
  AdminCatalogGemstoneTypeDto,
  AdminCatalogMaterialDto,
  AdminCatalogTemplateDetailDto,
  AdminCatalogTemplateDto,
  AdminCatalogVariantDto,
  CatalogRowStateDto,
} from '../dto/admin-catalog.response.dto';
import {
  toGemstoneDto,
  toGemstoneTypeDto,
  toIssueDto,
  toJson,
  toMaterialDto,
  toTemplateDetailDto,
  toTemplateDto,
  toVariantDto,
} from './catalog-http.mapper';

export function toAdminMaterialDto(
  material: CatalogMaterial,
): AdminCatalogMaterialDto {
  return { ...toMaterialDto(material), ...toRowStateDto(material.state) };
}

export function toAdminGemstoneTypeDto(
  type: CatalogGemstoneType,
): AdminCatalogGemstoneTypeDto {
  return { ...toGemstoneTypeDto(type), ...toRowStateDto(type.state) };
}

export function toAdminGemstoneDto(
  gemstone: CatalogGemstone,
): AdminCatalogGemstoneDto {
  return {
    ...toGemstoneDto(gemstone),
    ...toRowStateDto(gemstone.state),
    quantityAvailable: gemstone.quantityAvailable ?? 0,
  };
}

export function toAdminVariantDto(
  variant: CatalogVariant,
): AdminCatalogVariantDto {
  const { admin } = variant;
  return {
    ...toVariantDto(variant),
    ...toRowStateDto(admin?.state),
    stoneRulesOverride: admin?.stoneRulesOverrideJson
      ? toJson(admin.stoneRulesOverrideJson)
      : null,
    glbAssetId: admin?.glbAssetId ?? null,
    laborSource: admin?.laborSource ?? null,
    quantityAvailable: admin?.quantityAvailable ?? 0,
  };
}

export function toAdminTemplateDto(
  template: CatalogTemplate,
): AdminCatalogTemplateDto {
  return {
    ...toTemplateDto(template),
    ...toRowStateDto(template.state),
    variantCount: template.variantCount ?? 0,
  };
}

export function toAdminTemplateDetailDto(
  detail: CatalogTemplateDetail,
): AdminCatalogTemplateDetailDto {
  return {
    ...toTemplateDetailDto(detail),
    ...toRowStateDto(detail.template.state),
    variantCount: detail.template.variantCount ?? 0,
    materials: (detail.materials ?? []).map(toAdminMaterialDto),
    gemstoneTypes: (detail.gemstoneTypes ?? []).map(toAdminGemstoneTypeDto),
    gemstones: (detail.gemstones ?? []).map(toAdminGemstoneDto),
    variants: (detail.variants ?? []).map(toAdminVariantDto),
    publishIssues: (detail.publishIssues ?? []).map(toIssueDto),
  };
}

/** Every answer of CatalogAdminService has it. */
function toRowStateDto(state: CatalogRowState | undefined): CatalogRowStateDto {
  return {
    isActive: state?.isActive ?? false,
    createdAt: state?.createdAt ?? '',
    updatedAt: state?.updatedAt ?? '',
  };
}
