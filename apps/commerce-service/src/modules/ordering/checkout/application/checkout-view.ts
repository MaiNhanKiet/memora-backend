import type { PreviewEngraving, PreviewItem } from '@app/contracts';
import type { CartCatalog } from '../../../shared/cart-rings/cart-market.port';
import type { CheckedLine } from '../../../shared/cart-rings/check-lines';
import { DEFAULT_TEXT_HEIGHT_MM } from '../../../shared/engraving-text/draw-text';
import { DEFAULT_ENGRAVING_FONT } from '../../../shared/engraving-text/engraving-fonts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { isTakenInStore, type DrawnEngraving } from '../domain/drawn-engraving';
import type { OrderedLine } from '../domain/new-order';

/** Of a Custom ring that did not start from a blank of the catalog. */
const OWN_DESIGN = 'Nhẫn thiết kế riêng';

type LineNames = Pick<
  OrderedLine,
  'templateName' | 'materialName' | 'ringSizeCode'
>;

/** A Custom ring has its own material and size; its blank is only where it started. */
export function namesOf(
  { line }: CheckedLine,
  { variants, materialNames, ringSizes }: CartCatalog,
): LineNames {
  const variant = variants.get(line.ringVariantId ?? '');
  const custom = line.designType === 'CUSTOM' ? line : undefined;
  return {
    templateName: variant?.templateName ?? OWN_DESIGN,
    materialName:
      materialNames.get(custom?.materialId ?? '') ??
      variant?.materialName ??
      '',
    ringSizeCode:
      ringSizes.get(custom?.ringSizeId ?? '')?.code ??
      variant?.ringSizeCode ??
      '',
  };
}

export function toPreviewItem(
  checked: CheckedLine,
  catalog: CartCatalog,
  links: AssetLinks,
  drawn: readonly DrawnEngraving[] | undefined,
): PreviewItem {
  const { line, price, issues } = checked;
  const variant = catalog.variants.get(line.ringVariantId ?? '');
  const cover = variant && catalog.covers.get(variant.templateId);
  // Not drawn while the line has a problem: the rest is shown all the same.
  const engravings: readonly DrawnEngraving[] =
    drawn ?? (line.engravings ?? []).map((engraving) => ({ engraving }));
  return {
    itemId: line.id,
    designType: line.designType ?? 'PRESET',
    designName: line.name,
    ...namesOf(checked, catalog),
    coverImage: cover === undefined ? undefined : links.to(cover),
    stones: line.stones.map(({ positionCode, gemstoneId, quantity }) => {
      const { sku, name } = catalog.gemstones.get(gemstoneId) ?? {};
      return { positionCode, gemstoneId, quantity, sku, name };
    }),
    quantity: line.quantity,
    unitPriceVnd: price?.unitVnd.toString(),
    subtotalVnd: price && (price.unitVnd * BigInt(line.quantity)).toString(),
    priceLines: price && [...price.lines],
    issues: [...issues],
    engravings: engravings.map((item) => toPreviewEngraving(item, catalog)),
  };
}

function toPreviewEngraving(
  drawn: DrawnEngraving,
  { sources }: CartCatalog,
): PreviewEngraving {
  const { engraving, svg } = drawn;
  const { engravingType, zoneCode } = engraving;
  if (engraving.engravingType === 'TEXT') {
    const { text, font = DEFAULT_ENGRAVING_FONT } = engraving;
    const { heightMm = DEFAULT_TEXT_HEIGHT_MM } = engraving;
    return { engravingType, zoneCode, text, font, heightMm, svg };
  }
  const source = sources.get(engraving.engravingSourceId ?? '');
  return {
    engravingType,
    zoneCode,
    style: engraving.style,
    segmentStartMs:
      engraving.engravingType === 'SOUNDWAVE'
        ? engraving.segmentStartMs
        : undefined,
    sourceName: source?.isDeleted ? undefined : source?.name,
    svg,
    needsStoreVisit: isTakenInStore(drawn),
  };
}
