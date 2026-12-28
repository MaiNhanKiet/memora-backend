import type { Prisma } from '../../../../generated/prisma/client';

/** What `partName` reads of a stock lot or of a part of a ring. */
export const PART_NAMES = {
  ring_variants: {
    select: {
      sku: true,
      ring_templates: { select: { name: true } },
      materials: { select: { name: true } },
      ring_sizes: { select: { code: true } },
    },
  },
  gemstones: { select: { sku: true, name: true } },
} satisfies Prisma.ring_item_componentsInclude & Prisma.stock_lotsInclude;

type NamedPart = Pick<
  Prisma.stock_lotsGetPayload<{ include: typeof PART_NAMES }>,
  'ring_variants' | 'gemstones'
>;

/** Of a Preset blank or a gemstone; empty for a blank from the workshop, which has no SKU. */
export function partName({ ring_variants: blank, gemstones }: NamedPart): {
  readonly sku: string;
  readonly name: string;
} {
  return {
    sku: blank?.sku ?? gemstones?.sku ?? '',
    name: blank
      ? `${blank.ring_templates.name}, ${blank.materials.name}, size ${blank.ring_sizes.code}`
      : (gemstones?.name ?? ''),
  };
}
