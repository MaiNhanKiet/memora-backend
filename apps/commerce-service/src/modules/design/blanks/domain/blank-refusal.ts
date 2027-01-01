import type { RingDesign } from '../../shared/domain/ring-design';

export type BlankRefusal = 'ORDERED' | 'NOT_FOR_DESIGN';

/** Why a design takes no blank made by AI: that is for a Custom ring without a blank of the store. */
export function blankRefusal(
  design: Pick<RingDesign, 'status' | 'designType' | 'ringVariantId'>,
): BlankRefusal | undefined {
  if (design.status === 'ORDERED') return 'ORDERED';
  return design.designType === 'CUSTOM' && design.ringVariantId === undefined
    ? undefined
    : 'NOT_FOR_DESIGN';
}
