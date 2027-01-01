import type { ErrorReason } from '@app/common';
import type { ShownCatalog } from '../../shared/application/studio-catalog.port';
import type { DesignedRing } from '../../shared/domain/ring-design';

/**
 * Why a ring cannot be made from this blank. The size is up to the Jeweler, who can resize a blank; the
 * metal is what the price is for.
 */
export function blankProblem(
  blankId: string,
  ring: DesignedRing,
  { variants }: Pick<ShownCatalog, 'variants'>,
): ErrorReason | undefined {
  const blank = variants.get(blankId);
  const { materialId = variants.get(ring.ringVariantId ?? '')?.materialId } =
    ring;
  const problem = (code: string, message: string): ErrorReason => ({
    code,
    message,
    field: 'approvedVariantId',
  });
  if (!blank) return problem('RING_VARIANT_UNKNOWN', 'Không tìm thấy phôi này');
  if (!blank.isActive || !blank.isTemplateActive) {
    return problem('VARIANT_NOT_AVAILABLE', 'Phôi này hiện không còn dùng');
  }
  if (blank.materialId !== materialId) {
    return problem(
      'BLANK_MATERIAL_DIFFERENT',
      'Phôi này khác vật liệu khách đã chọn',
    );
  }
  return undefined;
}
