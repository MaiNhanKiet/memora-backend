import { type Review, reviewPreset } from '../../../shared/ring-designs/review';
import { reviewCustom, type StudioCatalog } from './review-custom';
import type { RingDesign } from './ring-design';

export function reviewDesign(
  design: Omit<RingDesign, 'id' | 'status' | 'createdAt' | 'updatedAt'>,
  catalog: StudioCatalog,
): Review {
  const { designType, ringVariantId } = design;
  // The table requires a blank for PRESET.
  return designType === 'PRESET' && ringVariantId !== undefined
    ? reviewPreset({ ...design, ringVariantId }, catalog)
    : reviewCustom(design, catalog);
}
