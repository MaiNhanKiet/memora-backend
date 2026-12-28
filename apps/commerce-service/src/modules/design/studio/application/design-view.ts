import type { Design } from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { toDesignParts } from '../../shared/application/design-parts';
import type { ShownCatalog } from '../../shared/application/studio-catalog.port';
import { reviewDesign } from '../../shared/domain/review-design';
import type { RingDesign } from '../../shared/domain/ring-design';

export function toDesign(
  design: RingDesign,
  catalog: ShownCatalog,
  links: AssetLinks,
): Design {
  return {
    ...toDesignParts(design, catalog, links),
    designId: design.id,
    designType: design.designType,
    status: design.status,
    quantity: design.quantity,
    // An ordered ring is what it was on the day of the order.
    issues:
      design.status === 'ORDERED' ? [] : reviewDesign(design, catalog).all,
    createdAt: design.createdAt.toISOString(),
    updatedAt: design.updatedAt.toISOString(),
  };
}
