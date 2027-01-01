import type { ErrorReason } from '@app/common';
import type { IssuedPartDecision } from '@app/contracts';
import type { Prisma, work_orders } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';
import type { HeldPieces } from './move-stock';
import { PART_NAMES, partName } from './part-name';

/** Pieces a Jeweler has. */
export interface IssuedPart extends HeldPieces {
  readonly name: string;
  readonly positionCode?: string;
  readonly itemNo: number;
  readonly lotCode: string;
}

/** Everything a Jeweler has of an order. The stock must be locked. */
export function issuedPartsOf(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<IssuedPart[]> {
  return issuedOfRings(tx, { order_id: orderId });
}

/** The same for these rings only. */
export function issuedOfRings(
  client: V3Client,
  rings: Prisma.ring_itemsWhereInput,
): Promise<IssuedPart[]> {
  return readIssued(client, { ring_item_components: { ring_items: rings } });
}

/**
 * What was given out for this one work order. A ring that is repaired keeps the parts it was made of, and
 * they are ISSUED too: those are older than the work order. A ring that is made again has no other parts:
 * use `issuedOfRings`, its parts can be older than a work order that was stopped.
 */
export function issuedForWork(
  client: V3Client,
  work: Pick<work_orders, 'ring_item_id' | 'created_at'>,
): Promise<IssuedPart[]> {
  return readIssued(client, partsForWork(work));
}

export function partsForWork({
  ring_item_id,
  created_at,
}: Pick<
  work_orders,
  'ring_item_id' | 'created_at'
>): Prisma.stock_allocationsWhereInput {
  return {
    ring_item_components: { ring_item_id },
    created_at: { gte: created_at },
  };
}

async function readIssued(
  client: V3Client,
  where: Prisma.stock_allocationsWhereInput,
): Promise<IssuedPart[]> {
  const rows = await client.stock_allocations.findMany({
    where: { status: 'ISSUED', ...where },
    include: {
      stock_lots: { select: { lot_code: true } },
      ring_item_components: {
        include: { ...PART_NAMES, ring_items: { select: { item_no: true } } },
      },
    },
    orderBy: [
      { ring_item_components: { ring_items: { item_no: 'asc' } } },
      { ring_item_components: { component_type: 'desc' } },
      { ring_item_components: { position_code: 'asc' } },
      { id: 'asc' },
    ],
  });
  return rows.map(({ ring_item_components: part, stock_lots, ...row }) => ({
    id: row.id,
    stock_lot_id: row.stock_lot_id,
    quantity: row.quantity,
    name: partName(part).name,
    positionCode: part.position_code ?? undefined,
    itemNo: part.ring_items.item_no,
    lotCode: stock_lots.lot_code,
  }));
}

/**
 * What stands between the decisions of the Manager and what the Jeweler really has: every issued part
 * when one of them has no decision, else the decisions about something that is not issued.
 */
export function undecidedParts(
  issued: readonly IssuedPart[],
  decisions: readonly IssuedPartDecision[],
): ErrorReason[] {
  const decided = new Set(decisions.map(({ allocationId }) => allocationId));
  if (issued.some(({ id }) => !decided.has(id))) {
    return issued.map((part) => ({
      code: 'PART_ISSUED',
      message: describePart(part),
      field: part.id,
    }));
  }
  const known = new Set(issued.map(({ id }) => id));
  return [...decided]
    .filter((id) => !known.has(id))
    .map((id) => ({
      code: 'PART_NOT_ISSUED',
      message: 'Vật tư này không còn ở chỗ thợ',
      field: id,
    }));
}

/** The decisions that would put a lost part back into the stock: it can only be written off. */
export function returnedParts(
  issued: readonly IssuedPart[],
  decisions: readonly IssuedPartDecision[],
): ErrorReason[] {
  const returned = new Set(
    decisions
      .filter(({ action }) => action === 'RETURN')
      .map(({ allocationId }) => allocationId),
  );
  return issued
    .filter(({ id }) => returned.has(id))
    .map((part) => ({
      code: 'PART_LOST',
      message: `${describePart(part)}: đã thất lạc cùng kiện hàng nên không nhập lại kho được, hãy chọn hủy bỏ`,
      field: part.id,
    }));
}

/** `Nhẫn 1: 2 × CZ tròn 5 mm (MAIN), lô CZ-01` */
export function describePart(part: IssuedPart): string {
  const position = part.positionCode ? ` (${part.positionCode})` : '';
  return `Nhẫn ${part.itemNo}: ${part.quantity} × ${part.name}${position}, lô ${part.lotCode}`;
}
