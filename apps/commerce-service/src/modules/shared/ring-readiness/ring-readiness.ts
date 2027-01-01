import { Prisma } from '../../../../generated/prisma/client';
import { MISSING_STOCK } from '../stock-levels/hold-stock';
import type { V3Client } from '../v3-client';

/** Conditions on a ring `r`: all its parts are held, in lots that can be used. */
const PARTS_ARE_HELD = Prisma.sql`(
  NOT EXISTS (
    SELECT 1 FROM ordering.ring_item_components c
    WHERE c.ring_item_id = r.id AND ${MISSING_STOCK})
  AND NOT EXISTS (
    SELECT 1 FROM ordering.ring_item_components c
    JOIN inventory.stock_allocations a
      ON a.ring_item_component_id = c.id AND a.status = 'RESERVED'
    JOIN inventory.stock_lots l ON l.id = a.stock_lot_id AND l.status = 'BLOCKED'
    WHERE c.ring_item_id = r.id))`;

/** Its blank from the workshop is there, or it has none. */
const WORKSHOP_BLANK_IS_THERE = Prisma.sql`NOT EXISTS (
  SELECT 1 FROM ordering.ring_item_components c
  WHERE c.ring_item_id = r.id AND c.component_type = 'CUSTOM_BLANK'
    AND NOT EXISTS (
      SELECT 1 FROM inventory.custom_blank_orders b
      WHERE b.ring_item_component_id = c.id
        AND b.status IN ('QC_PASSED', 'ISSUED')))`;

/**
 * Condition on a ring `r` of a PROCESSING order: it has all its parts, its workshop blank and its
 * confirmed engravings, and nobody works on it yet. The lists, the counts and the notices use it;
 * `ringBlocks` of Production says the same with what is missing.
 */
export const RING_IS_READY = Prisma.sql`(
  r.status = 'PREPARING'
  AND ${PARTS_ARE_HELD}
  AND ${WORKSHOP_BLANK_IS_THERE}
  AND NOT EXISTS (
    SELECT 1 FROM personalization.ring_engravings e
    WHERE e.ring_item_id = r.id AND e.status <> 'CONFIRMED'))`;

/** What a ring that is made again still waits for. Its engravings were confirmed the first time. */
export async function partsOfRingAreThere(
  client: V3Client,
  ringItemId: string,
): Promise<{ readonly parts: boolean; readonly workshopBlank: boolean }> {
  const [ring] = await client.$queryRaw<
    { parts: boolean; workshop_blank: boolean }[]
  >`
    SELECT ${PARTS_ARE_HELD} AS parts, ${WORKSHOP_BLANK_IS_THERE} AS workshop_blank
    FROM ordering.ring_items r
    WHERE r.id = ${ringItemId}::uuid`;
  return { parts: ring.parts, workshopBlank: ring.workshop_blank };
}

export async function isRingReady(
  client: V3Client,
  ringItemId: string,
): Promise<boolean> {
  const [ring] = await client.$queryRaw<{ is_ready: boolean }[]>`
    SELECT (o.status = 'PROCESSING' AND ${RING_IS_READY}) AS is_ready
    FROM ordering.ring_items r
    JOIN ordering.orders o ON o.id = r.order_id
    WHERE r.id = ${ringItemId}::uuid`;
  return ring?.is_ready ?? false;
}
