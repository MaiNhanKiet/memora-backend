import {
  FINGERPRINT_DEFAULT_SHAPE,
  ORDER_REASONS,
  RING_ENGRAVING_REASONS,
  type RingEngravingStatus,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { readGeometrySpec } from '../../../shared/ring-configuration/stored-json';
import type { V3Client } from '../../../shared/v3-client';
import { refusal } from '../application/engraving-errors';
import type { NoticedOrder, OpenPrint, PrintPlace } from '../domain/open-print';

/**
 * Held until the transaction ends. Everything that changes the engravings of an order starts with
 * its row, as `lockOrder` of the ordering domain does; the payments are not needed here.
 */
export async function lockOrderRow(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
}

/** `engraving_config` of a fingerprint (Personalization document, 3.4). */
interface StoredConfig {
  readonly style?: string;
  readonly width_mm?: number;
}

/**
 * The prints of these places, in the same order. Refuses unless the order is PROCESSING and each
 * place is a fingerprint nobody has confirmed. `customerId` is absent for staff.
 */
export async function requireOpenPrints(
  client: V3Client,
  {
    orderId,
    customerId,
    places,
  }: {
    readonly orderId: string;
    readonly customerId?: string;
    readonly places: readonly PrintPlace[];
  },
): Promise<{ order: NoticedOrder; prints: OpenPrint[] }> {
  const order = await client.orders.findFirst({
    where: { id: orderId, customer_id: customerId },
    select: { id: true, order_code: true, customer_id: true, status: true },
  });
  if (!order) throw refusal(ORDER_REASONS.NOT_FOUND);
  if (order.status !== 'PROCESSING') {
    throw refusal(RING_ENGRAVING_REASONS.ORDER_NOT_PROCESSING);
  }
  const rows = await client.ring_engravings.findMany({
    where: {
      ring_items: { order_id: orderId },
      OR: places.map(({ ringItemId, zoneCode }) => ({
        ring_item_id: ringItemId,
        zone_code: zoneCode,
      })),
    },
  });
  const sizeOfZone = await zoneSizes(
    client,
    places.map(({ ringItemId }) => ringItemId),
  );
  return {
    order: {
      orderId: order.id,
      orderCode: order.order_code,
      customerId: order.customer_id,
    },
    prints: places.map(({ ringItemId, zoneCode }): OpenPrint => {
      const row = rows.find(
        (item) =>
          item.ring_item_id === ringItemId && item.zone_code === zoneCode,
      );
      if (!row) throw refusal(RING_ENGRAVING_REASONS.NOT_FOUND);
      if (row.engraving_type !== 'FINGERPRINT') {
        throw refusal(RING_ENGRAVING_REASONS.NOT_A_FINGERPRINT);
      }
      if (row.status === 'CONFIRMED') {
        throw refusal(RING_ENGRAVING_REASONS.CONFIRMED);
      }
      const { style, width_mm } = (row.engraving_config ?? {}) as StoredConfig;
      return {
        engravingId: row.id,
        ringItemId,
        zoneCode,
        status: row.status as RingEngravingStatus,
        sourceId: row.engraving_source_id ?? undefined,
        artworkAssetId: row.artwork_asset_id ?? undefined,
        frame: style ?? FINGERPRINT_DEFAULT_SHAPE,
        sizeMm: width_mm ?? sizeOfZone(ringItemId, zoneCode),
      };
    }),
  };
}

/** A Preset ring has no size of its own: the zone of its blank says it. */
async function zoneSizes(
  client: V3Client,
  ringItemIds: readonly string[],
): Promise<(ringItemId: string, zoneCode: string) => number | undefined> {
  const blanks = await client.ring_item_components.findMany({
    where: {
      ring_item_id: { in: [...new Set(ringItemIds)] },
      ring_variant_id: { not: null },
    },
    select: {
      ring_item_id: true,
      ring_variants: { select: { geometry_spec: true } },
    },
  });
  return (ringItemId, zoneCode) => {
    const blank = blanks.find((row) => row.ring_item_id === ringItemId);
    if (!blank?.ring_variants) return undefined;
    const { engraving_zones: zones = [] } = readGeometrySpec(
      blank.ring_variants.geometry_spec,
    );
    const zone = zones.find(({ code }) => code === zoneCode);
    return (zone?.default?.size_mm ?? zone?.size_mm)?.[0];
  };
}

/** The print an engraving has from now on, waiting for the customer. */
export async function givePrint(
  tx: Prisma.TransactionClient,
  { engravingId, frame, sizeMm }: OpenPrint,
  print: { readonly sourceId: string; readonly artworkAssetId: string },
  now: Date,
): Promise<void> {
  await tx.ring_engravings.update({
    where: { id: engravingId },
    data: {
      engraving_source_id: print.sourceId,
      artwork_asset_id: print.artworkAssetId,
      engraving_config: {
        style: frame,
        ...(sizeMm !== undefined && { width_mm: sizeMm }),
      },
      status: 'WAITING_CONFIRM' satisfies RingEngravingStatus,
      updated_at: now,
    },
  });
}
