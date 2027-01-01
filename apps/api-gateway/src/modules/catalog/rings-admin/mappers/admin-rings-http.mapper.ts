import type {
  CatalogTemplateCreateRequest,
  CatalogTemplateUpdateRequest,
  CatalogVariantsCreateRequest,
  CatalogVariantUpdateRequest,
  VerifiedActor,
} from '@app/contracts';
import type {
  CreateCatalogTemplateBodyDto,
  CreateCatalogVariantsBodyDto,
  UpdateCatalogTemplateBodyDto,
  UpdateCatalogVariantBodyDto,
} from '../dto/admin-rings.request.dto';

export function toCreateTemplateRequest(
  actor: VerifiedActor,
  body: CreateCatalogTemplateBodyDto,
): CatalogTemplateCreateRequest {
  return {
    actor,
    code: body.code,
    name: body.name,
    description: body.description ?? undefined,
    galleryAssetIds: body.galleryAssetIds ?? [],
    glbAssetId: body.glbAssetId,
    geometrySchemaJson: JSON.stringify(body.geometrySchema),
    stoneRulesJson: JSON.stringify(body.stoneRules),
  };
}

export function toUpdateTemplateRequest(
  actor: VerifiedActor,
  templateId: string,
  body: UpdateCatalogTemplateBodyDto,
): CatalogTemplateUpdateRequest {
  return {
    actor,
    templateId,
    expectedUpdatedAt: body.expectedUpdatedAt ?? undefined,
    name: body.name ?? undefined,
    description: emptyWhenNull(body.description),
    gallery: body.galleryAssetIds && { ids: body.galleryAssetIds },
    glbAssetId: body.glbAssetId ?? undefined,
    geometrySchemaJson:
      body.geometrySchema && JSON.stringify(body.geometrySchema),
    stoneRulesJson: body.stoneRules && JSON.stringify(body.stoneRules),
    isActive: body.isActive ?? undefined,
  };
}

export function toCreateVariantsRequest(
  actor: VerifiedActor,
  body: CreateCatalogVariantsBodyDto,
): CatalogVariantsCreateRequest {
  return {
    actor,
    templateId: body.templateId,
    variants: body.variants.map((variant) => ({
      materialId: variant.materialId,
      ringSizeId: variant.ringSizeId,
      sku: variant.sku,
      standardWeightG: variant.standardWeightG,
      glbAssetId: variant.glbAssetId ?? undefined,
      geometrySpecJson: JSON.stringify(variant.geometrySpec),
      stoneRulesOverrideJson: variant.stoneRulesOverride
        ? JSON.stringify(variant.stoneRulesOverride)
        : undefined,
      isActive: variant.isActive ?? undefined,
    })),
  };
}

export function toUpdateVariantRequest(
  actor: VerifiedActor,
  variantId: string,
  body: UpdateCatalogVariantBodyDto,
): CatalogVariantUpdateRequest {
  return {
    actor,
    variantId,
    expectedUpdatedAt: body.expectedUpdatedAt ?? undefined,
    standardWeightG: body.standardWeightG ?? undefined,
    glbAssetId: emptyWhenNull(body.glbAssetId),
    geometrySpecJson: body.geometrySpec && JSON.stringify(body.geometrySpec),
    // Null becomes the text `null`: inherit again.
    stoneRulesOverrideJson:
      body.stoneRulesOverride === undefined
        ? undefined
        : JSON.stringify(body.stoneRulesOverride),
    isActive: body.isActive ?? undefined,
  };
}

/** The RPC says "remove it" with an empty string, because null is not sent. */
export function emptyWhenNull(
  value: string | null | undefined,
): string | undefined {
  return value === null ? '' : value;
}
