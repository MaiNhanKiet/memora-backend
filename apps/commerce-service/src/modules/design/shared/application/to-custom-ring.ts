import type { CustomRing } from '../../../shared/price-book/custom-estimate';
import type { StudioCatalog } from '../domain/review-custom';
import type { DesignContent } from '../domain/ring-design';

/** A reviewed design as its estimate needs it. */
export function toCustomRing(
  {
    ringVariantId,
    materialId,
    ringSizeId,
    stones,
    engravings,
  }: Omit<DesignContent, 'designType'>,
  { variants, gemstones, materials }: StudioCatalog,
): CustomRing {
  const blank =
    ringVariantId === undefined ? undefined : variants.get(ringVariantId);
  const chosen =
    materialId === undefined ? undefined : materials.get(materialId);
  return {
    blank,
    material:
      materialId !== undefined && chosen
        ? { id: materialId, name: chosen.label }
        : blank && { id: blank.materialId, name: blank.materialName },
    ringSizeId: ringSizeId ?? blank?.ringSizeId,
    stones,
    engravings,
    gemstones,
  };
}
