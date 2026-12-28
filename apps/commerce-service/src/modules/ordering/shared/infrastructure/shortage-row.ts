import type { ShortageChoice } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PART_NAMES, partName } from '../../../shared/stock-levels/part-name';
import type { StoredShortage } from '../domain/shortage';

/** What `toStoredShortage` reads besides the row. */
export const SHORTAGE_PARTS = {
  ring_item_components: {
    include: {
      ...PART_NAMES,
      ring_items: { select: { item_no: true, order_id: true } },
    },
  },
} satisfies Prisma.material_shortagesInclude;

export type ShortageRow = Prisma.material_shortagesGetPayload<{
  include: typeof SHORTAGE_PARTS;
}>;

export function toStoredShortage(row: ShortageRow): StoredShortage {
  const { ring_item_components: part } = row;
  return {
    id: row.id,
    ringItemId: part.ring_item_id,
    itemNo: part.ring_items.item_no,
    kind: part.gemstone_id ? 'GEMSTONE' : 'BLANK',
    name: partName(part).name,
    positionCode: part.position_code ?? undefined,
    missingQuantity: row.missing_quantity,
    // A DATE is midnight UTC here.
    expectedAt: row.expected_at?.toISOString().slice(0, 10),
    isUnavailable: row.unavailable,
    note: row.manager_note ?? undefined,
    choice: (row.customer_choice ?? undefined) as ShortageChoice | undefined,
    createdAt: row.created_at,
  };
}
