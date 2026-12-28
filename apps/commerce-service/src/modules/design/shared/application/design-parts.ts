import type { DesignRing, QuotedDesign } from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import type { DesignedRing } from '../domain/ring-design';
import type { ShownCatalog } from './studio-catalog.port';
import { toWireEngraving, toWireStone } from './wire-parts';

export function toDesignParts(
  ring: DesignedRing,
  catalog: ShownCatalog,
  links: AssetLinks,
): QuotedDesign {
  const { materialId, ringSizeId, ringVariantId, glbAssetId } = ring;
  return {
    name: ring.name,
    ringVariantId,
    materialId,
    materialName: materialId && catalog.materials.get(materialId)?.label,
    ringSizeId,
    ringSizeCode: ringSizeId && catalog.ringSizes.get(ringSizeId)?.label,
    changes: { ...ring.changes },
    glbScale: ring.glbScale,
    stones: ring.stones.map((stone) => toWireStone(stone, catalog.gemstones)),
    engravings: ring.engravings.map((engraving) =>
      toWireEngraving(engraving, catalog.sources),
    ),
    memoryEnabled: ring.memoryEnabled,
    glb: glbAssetId === undefined ? undefined : links.to(glbAssetId),
    ring:
      ringVariantId === undefined
        ? undefined
        : toDesignRing(ringVariantId, catalog, links),
  };
}

/** Undefined when the blank is not in the catalog. */
export function toDesignRing(
  ringVariantId: string,
  { variants, covers }: Pick<ShownCatalog, 'variants' | 'covers'>,
  links: AssetLinks,
): DesignRing | undefined {
  const variant = variants.get(ringVariantId);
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
