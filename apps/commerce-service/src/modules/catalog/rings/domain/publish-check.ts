import type { CatalogIssue } from '@app/contracts';
import { stoneSlots, type OfferedBlank, type RingOffers } from './ring-offers';

const SKUS_IN_MESSAGE = 5;

/**
 * Everything the database says is missing before a template can be sold. The files are checked by
 * the caller. Stock is not needed: a ring that is sold out stays in the catalog.
 */
export function publishIssues({
  galleryImages,
  blanks,
  materialNames,
  offers,
}: {
  galleryImages: number;
  /** The Preset variants with an active material and size. */
  blanks: readonly OfferedBlank[];
  materialNames: ReadonlyMap<string, string>;
  offers: RingOffers;
}): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const add = (code: string, message: string) => issues.push({ code, message });
  if (galleryImages === 0) add('GALLERY_EMPTY', 'Cần ít nhất một ảnh');
  if (blanks.length === 0) {
    add(
      'NO_PRESET_VARIANT',
      'Cần ít nhất một biến thể bán sẵn đang bật, có chất liệu và size đang bật',
    );
  }

  for (const materialId of new Set(blanks.map((blank) => blank.materialId))) {
    if (offers.prices.materialPerGram(materialId) !== null) continue;
    add(
      'MATERIAL_PRICE_MISSING',
      `Chưa có giá mỗi gram của ${materialNames.get(materialId) ?? materialId}`,
    );
  }

  const withoutLabor = blanks
    .filter(
      ({ variantId, templateId }) =>
        offers.prices.labor(variantId, templateId) === null,
    )
    .map(({ sku }) => sku);
  if (withoutLabor.length > 0) {
    const more = withoutLabor.length - SKUS_IN_MESSAGE;
    add(
      'LABOR_PRICE_MISSING',
      `Chưa có giá công của ${withoutLabor.slice(0, SKUS_IN_MESSAGE).join(', ')}${more > 0 ? ` và ${more} SKU khác` : ''}`,
    );
  }

  // Variants that share a group mostly share its rule, so each group is reported once.
  const reported = new Set<string>();
  for (const { group, rule } of blanks.flatMap(stoneSlots)) {
    if (reported.has(group)) continue;
    const stones = offers.stonesFor(rule);
    if (stones.length === 0) {
      reported.add(group);
      add('GEMSTONE_MISSING', `Chưa có viên đá nào hợp với vị trí ${group}`);
    } else if (
      stones.every(
        ({ gemstoneId }) => offers.prices.gemstone(gemstoneId) === null,
      )
    ) {
      reported.add(group);
      add(
        'GEMSTONE_PRICE_MISSING',
        `Chưa có giá của viên đá nào hợp với vị trí ${group}`,
      );
    }
  }
  return issues;
}
