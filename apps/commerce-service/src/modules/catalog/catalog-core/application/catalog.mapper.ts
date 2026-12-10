import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type {
  AnchorNode,
  TemplateGalleryImage,
  GemstoneOptionResponse,
  GemstoneSlotResponse,
  MaterialResponse,
  ResizePolicyItem,
  TemplateResponse,
  TemplateVariantResponse,
} from '@app/contracts';
import type {
  GalleryImageRecord,
  GemstoneOptionRecord,
  GemstoneSlotRecord,
  MaterialRecord,
  ResizePolicyVariantRecord,
  RingTemplateRecord,
  TemplateVariantRecord,
} from './catalog.repository';
import { engravingAnchorOf } from './engraving-spec';

export const CATALOG_CDN_BASE_URL = Symbol('CATALOG_CDN_BASE_URL');
export const DEFAULT_CATALOG_CDN_BASE_URL = 'https://cdn.memora.style';

export function resolveGlbUrl(
  key: string,
  cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
): string {
  if (!key) return '';
  if (key.startsWith('http://') || key.startsWith('https://')) {
    return key;
  }
  const normalizedBase = (cdnBaseUrl || DEFAULT_CATALOG_CDN_BASE_URL).replace(
    /\/+$/,
    '',
  );
  const cleanKey = key.replace(/^\/+/, '');
  return `${normalizedBase}/${cleanKey}`;
}

/** Client-facing mapping version of a template: stored integer as "<n>.0" ("1.0" before any GLB upload). */
export function formatMappingVersion(mappingVersion?: number): string {
  return `${mappingVersion ?? 1}.0`;
}

export function sortGallery(
  images: readonly GalleryImageRecord[],
): GalleryImageRecord[] {
  return [...images].sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Short sha256 of the stored gallery (sorted by sortOrder, fixed key order); empty gallery has a stable value too. */
export function galleryRevision(images: readonly GalleryImageRecord[]): string {
  const canonical = sortGallery(images).map((image) => [
    image.id,
    image.assetKey,
    image.sortOrder,
    image.isPrimary,
  ]);
  return createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex')
    .slice(0, 16);
}

export function toGalleryResponse(
  images: readonly GalleryImageRecord[],
  cdnBaseUrl: string,
): TemplateGalleryImage[] {
  return sortGallery(images).map((image) => ({
    id: image.id,
    url: resolveGlbUrl(image.assetKey, cdnBaseUrl),
    sortOrder: image.sortOrder,
    isPrimary: image.isPrimary,
  }));
}

export function toTemplateResponse(
  entity: RingTemplateRecord,
  cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
): TemplateResponse {
  return {
    id: entity.id,
    templateCode: entity.code,
    name: entity.name,
    description: entity.description ?? '',
    gender: 'UNISEX',
    engraveSurfaceType:
      engravingAnchorOf(entity.engraveSpecJson)?.surfaceType ?? 'NONE',
    model3dAssetKey: entity.glbAssetKey,
    glbUrl: resolveGlbUrl(entity.glbAssetKey, cdnBaseUrl),
    mappingVersion: formatMappingVersion(entity.mappingVersion),
    defaultMaterialId: '',
    status: entity.status,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
    galleryImages: toGalleryResponse(entity.galleryImages, cdnBaseUrl),
    galleryRevision: galleryRevision(entity.galleryImages),
  };
}

export function toMaterialResponse(entity: MaterialRecord): MaterialResponse {
  return {
    id: entity.id,
    materialCode: entity.code,
    name: entity.name,
    metalType: entity.materialFamily ?? 'GOLD',
    purityKarat: Math.round(entity.purityPercent ?? 18),
    densityGCm3: 15.58,
    status: entity.status,
    color: entity.color,
    purityPercent: entity.purityPercent,
    updatedAt: entity.updatedAt.toISOString(),
  };
}

/** Deterministic short revision of a (variant, group) option set; independent of row order. */
export function compatibilityRevision(optionIds: readonly string[]): string {
  return createHash('sha256')
    .update([...optionIds].sort().join(','))
    .digest('hex')
    .slice(0, 16);
}

export function toVariantResponse(
  entity: TemplateVariantRecord,
  inStock?: boolean,
): TemplateVariantResponse {
  return {
    id: entity.id,
    ringTemplateId: entity.ringTemplateId,
    materialId: entity.materialId,
    standardSize: entity.standardSize,
    maxUpDelta: entity.maxUpDelta,
    maxDownDelta: entity.maxDownDelta,
    resizeMethod: entity.resizeMethod,
    addedMetalAllowed: entity.addedMetalAllowed,
    localWallThicknessMm: entity.localWallThicknessMm,
    minRemainingWallThicknessMm: entity.minRemainingWallThicknessMm,
    maxSafeEngravingDepthMm: entity.maxSafeEngravingDepthMm,
    status: entity.status,
    updatedAt: entity.updatedAt.toISOString(),
    collectionCodes: [...entity.collectionCodes],
    ...(inStock === undefined ? {} : { inStock }),
  };
}

export function toGemstoneOptionResponse(
  entity: GemstoneOptionRecord,
  inStock?: boolean,
): GemstoneOptionResponse {
  return {
    id: entity.id,
    stoneCode: entity.code,
    name: entity.name,
    stoneType: entity.stoneType,
    shape: entity.shape,
    color: entity.colorGrade ?? '',
    clarity: entity.clarityGrade ?? '',
    dimensionLengthMm: entity.lengthMm,
    dimensionWidthMm: entity.widthMm,
    isCertified: entity.certifiedRequired,
    status: entity.status,
    ...(inStock === undefined ? {} : { inStock }),
  };
}

export function toGemstoneSlotResponse(
  entity: GemstoneSlotRecord,
  ringTemplateId = '',
): GemstoneSlotResponse {
  return {
    id: entity.id,
    ringTemplateId,
    slotNumber: entity.slotIndex,
    slotType: 'CENTER_STONE',
    gemstoneGroupId: entity.gemstoneGroupId,
    anchorNodeName: entity.glbNodeName,
    isRequired: entity.isRequired,
  };
}

/**
 * Anchors of the template GLB: one per gemstone slot, plus the engraving surface when the
 * template's engraving spec names one. The engraving anchor uses the node and surface type
 * recorded from the GLB, never a fixed name, so it always points at a node that exists.
 */
export function toAnchorNodes(
  slots: readonly GemstoneSlotRecord[],
  engraving?: { nodeName: string; surfaceType: string },
): AnchorNode[] {
  const anchors: AnchorNode[] = slots.map((slot) => ({
    nodeName: slot.glbNodeName,
    slotNumber: slot.slotIndex,
    slotType: 'CENTER_STONE',
  }));

  if (engraving) {
    anchors.push({
      nodeName: engraving.nodeName,
      surfaceType: engraving.surfaceType,
    });
  }

  return anchors;
}

export function toResizePolicyItem(
  v: ResizePolicyVariantRecord,
): ResizePolicyItem {
  const up = v.maxUpDelta ?? 0;
  const down = v.maxDownDelta ?? 0;
  return {
    templateVariantId: v.id,
    templateId: v.ringTemplateId,
    templateName: v.templateName,
    materialName: v.materialName,
    standardSize: v.standardSize,
    minSize: v.standardSize - down,
    maxSize: v.standardSize + up,
    maxUpDelta: up,
    maxDownDelta: down,
    resizeMethod: v.resizeMethod ?? 'STRETCH_COMPRESS',
    addedMetalAllowed: v.addedMetalAllowed,
    localWallThicknessMm: v.localWallThicknessMm,
    minRemainingWallThicknessMm: v.minRemainingWallThicknessMm,
    maxSafeEngravingDepthMm: v.maxSafeEngravingDepthMm,
    status: v.status,
    updatedAt: v.updatedAt.toISOString(),
  };
}

export function parseExpectedUpdatedAt(value: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('expectedUpdatedAt must be an ISO date');
  }
  return parsed;
}
