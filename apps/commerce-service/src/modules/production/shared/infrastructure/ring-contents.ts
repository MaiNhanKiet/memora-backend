import type {
  OrderComponentType,
  PricedEngravingType,
  RingEngravingStatus,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PART_NAMES, partName } from '../../../shared/stock-levels/part-name';
import type { V3Client } from '../../../shared/v3-client';
import type { RingEngraving, RingPart } from '../domain/stored-work-order';

const WITH_STOCK = {
  ...PART_NAMES,
  stock_allocations: {
    where: { status: { in: ['RESERVED', 'ISSUED'] } },
    include: { stock_lots: { select: { lot_code: true, status: true } } },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ring_item_componentsInclude;

type PartRow = Prisma.ring_item_componentsGetPayload<{
  include: typeof WITH_STOCK;
}>;
type BlankRow = Prisma.custom_blank_ordersGetPayload<object>;

export interface RingContents {
  readonly parts: readonly RingPart[];
  readonly engravings: readonly RingEngraving[];
}

/**
 * By ring id. To decide something on the parts, the stock must be locked; on the engravings, the order.
 *
 * Components and workshop blanks have a partial unique index on what they belong to, which Prisma takes
 * for "at most one": they are read by themselves.
 */
export async function readContents(
  client: V3Client,
  ringItemIds: readonly string[],
): Promise<Map<string, RingContents>> {
  const ids = [...ringItemIds];
  // One after the other: `client` can be a transaction, which has one connection.
  const parts = await client.ring_item_components.findMany({
    where: { ring_item_id: { in: ids } },
    include: WITH_STOCK,
    // The blank first: it has no position.
    orderBy: { position_code: { sort: 'asc', nulls: 'first' } },
  });
  const blanks = await client.custom_blank_orders.findMany({
    where: {
      status: { in: ['ORDERED', 'QC_PASSED', 'ISSUED'] },
      ring_item_components: { ring_item_id: { in: ids } },
    },
  });
  const engravings = await client.ring_engravings.findMany({
    where: { ring_item_id: { in: ids } },
    orderBy: { zone_code: 'asc' },
  });
  return new Map(
    ids.map((id) => [
      id,
      {
        parts: parts
          .filter((row) => row.ring_item_id === id)
          .map((row) =>
            toPart(
              row,
              blanks.find((blank) => blank.ring_item_component_id === row.id),
            ),
          ),
        engravings: engravings
          .filter((row) => row.ring_item_id === id)
          .map(toEngraving),
      },
    ]),
  );
}

function toPart(row: PartRow, blank: BlankRow | undefined): RingPart {
  return {
    componentId: row.id,
    componentType: row.component_type as OrderComponentType,
    item: row.component_type === 'CUSTOM_BLANK' ? undefined : partName(row),
    positionCode: row.position_code ?? undefined,
    quantity: row.quantity,
    allocations: row.stock_allocations.map((item) => ({
      allocationId: item.id,
      lotId: item.stock_lot_id,
      lotCode: item.stock_lots.lot_code,
      isLotBlocked: item.stock_lots.status === 'BLOCKED',
      quantity: item.quantity,
      status: item.status as 'RESERVED' | 'ISSUED',
    })),
    workshopBlank: blank && {
      id: blank.id,
      status: blank.status as 'ORDERED' | 'QC_PASSED' | 'ISSUED',
      cadReference: blank.cad_reference ?? undefined,
      supplierName: blank.supplier_name,
    },
  };
}

function toEngraving(
  row: Prisma.ring_engravingsGetPayload<object>,
): RingEngraving {
  const config = (row.engraving_config ?? {}) as {
    font?: string;
    height_mm?: number;
    style?: string;
  };
  return {
    id: row.id,
    engravingType: row.engraving_type as PricedEngravingType,
    zoneCode: row.zone_code,
    status: row.status as RingEngravingStatus,
    confirmedAt: row.confirmed_at ?? undefined,
    text: row.text_content ?? undefined,
    font: config.font,
    heightMm: config.height_mm,
    style: config.style,
    artworkAssetId: row.artwork_asset_id ?? undefined,
  };
}
