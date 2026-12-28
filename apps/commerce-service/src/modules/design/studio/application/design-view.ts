import type { Design, DesignRing } from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import {
  toWireEngraving,
  toWireStone,
} from '../../shared/application/wire-parts';
import { reviewDesign } from '../domain/review-design';
import type { RingDesign } from '../domain/ring-design';
import type { ShownCatalog } from './studio-catalog.port';

export function toDesign(
  design: RingDesign,
  catalog: ShownCatalog,
  links: AssetLinks,
): Design {
  const { materialId, ringSizeId, glbAssetId } = design;
  return {
    designId: design.id,
    name: design.name,
    designType: design.designType,
    status: design.status,
    ringVariantId: design.ringVariantId,
    materialId,
    materialName: materialId && catalog.materials.get(materialId)?.label,
    ringSizeId,
    ringSizeCode: ringSizeId && catalog.ringSizes.get(ringSizeId)?.label,
    changes: { ...design.changes },
    glbScale: design.glbScale,
    stones: design.stones.map((stone) => toWireStone(stone, catalog.gemstones)),
    engravings: design.engravings.map((engraving) =>
      toWireEngraving(engraving, catalog.sources),
    ),
    memoryEnabled: design.memoryEnabled,
    quantity: design.quantity,
    glb: glbAssetId === undefined ? undefined : links.to(glbAssetId),
    ring: toRing(design.ringVariantId, catalog, links),
    // An ordered ring is what it was on the day of the order.
    issues:
      design.status === 'ORDERED' ? [] : reviewDesign(design, catalog).all,
    createdAt: design.createdAt.toISOString(),
    updatedAt: design.updatedAt.toISOString(),
  };
}

function toRing(
  ringVariantId: string | undefined,
  { variants, covers }: ShownCatalog,
  links: AssetLinks,
): DesignRing | undefined {
  const variant =
    ringVariantId === undefined ? undefined : variants.get(ringVariantId);
  if (!variant) return undefined;
  const cover = covers.get(variant.templateId);
  return {
    sku: variant.sku,
    templateId: variant.templateId,
    templateName: variant.templateName,
    materialName: variant.materialName,
    ringSizeCode: variant.ringSizeCode,
    innerDiameterMm: variant.innerDiameterMm,
    coverImage: cover === undefined ? undefined : links.to(cover),
  };
}
