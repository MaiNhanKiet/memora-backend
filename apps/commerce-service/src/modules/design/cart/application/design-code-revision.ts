import { createHash } from 'node:crypto';
import { stableJson } from '../../../shared/idempotency/request-id';
import type { CartDraftRecord } from './cart.repository';

/**
 * Fingerprint of the source draft configuration that a Design Code copy is built
 * from. Preview returns it; redeem recomputes it from the source it locks and
 * rejects the copy when the owner changed the source in between.
 */
export function computeDesignCodeSourceRevision(
  source: Pick<
    CartDraftRecord,
    | 'templateVariantId'
    | 'targetSize'
    | 'personalizationPackage'
    | 'memoryEnabled'
    | 'gemstoneConfigJson'
  >,
): string {
  return createHash('sha256')
    .update(
      stableJson({
        templateVariantId: source.templateVariantId,
        targetSize: Number(source.targetSize),
        personalizationPackage: source.personalizationPackage,
        memoryEnabled: source.memoryEnabled,
        gemstoneConfigJson: source.gemstoneConfigJson ?? null,
      }),
    )
    .digest('hex')
    .slice(0, 16);
}
