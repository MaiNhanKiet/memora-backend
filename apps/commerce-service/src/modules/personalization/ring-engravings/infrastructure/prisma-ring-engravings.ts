import { Injectable } from '@nestjs/common';
import {
  ORDER_REASONS,
  RING_ENGRAVING_REASONS,
  type PricedEngravingType,
  type RingEngravingStatus,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { isRingReady } from '../../../shared/ring-readiness/ring-readiness';
import type { V3Client } from '../../../shared/v3-client';
import { refusal } from '../../shared/application/engraving-errors';
import type {
  NoticedOrder,
  OpenPrint,
  PrintPlace,
} from '../../shared/domain/open-print';
import {
  givePrint,
  lockOrderRow,
  requireOpenPrints,
} from '../../shared/infrastructure/open-prints';
import type {
  CustomerRing,
  EngravedRing,
  RingEngravingRepository,
} from '../application/ring-engravings.port';
import type { WaitingOrder } from '../domain/reminder';
import {
  engravingTokenOf,
  type EngravingConfig,
  type StoredEngraving,
} from '../domain/ring-engraving';

const PARTS = {
  engraving_sources: { select: { name: true, deleted_at: true } },
} satisfies Prisma.ring_engravingsInclude;

type EngravingRow = Prisma.ring_engravingsGetPayload<{ include: typeof PARTS }>;

interface WaitingRow {
  id: string;
  order_code: string;
  customer_id: string;
  is_print_missing: boolean;
  since: Date;
}

@Injectable()
export class PrismaRingEngravings implements RingEngravingRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(ring: CustomerRing): Promise<EngravedRing> {
    const { order, status, engravings } = await readRing(this.prisma, ring);
    return {
      order: { ...order, isProcessing: status === 'PROCESSING' },
      engravings,
      isReady: await isRingReady(this.prisma, ring.ringItemId),
    };
  }

  async requirePrint(
    orderId: string,
    customerId: string,
    place: PrintPlace,
  ): Promise<OpenPrint> {
    const { prints } = await requireOpenPrints(this.prisma, {
      orderId,
      customerId,
      places: [place],
    });
    return prints[0];
  }

  async findPrint(customerId: string, sourceId: string) {
    const source = await this.prisma.engraving_sources.findFirst({
      where: activePrint(customerId, sourceId),
      select: { processed_asset_id: true },
    });
    return source
      ? { cleanedAssetId: source.processed_asset_id ?? undefined }
      : undefined;
  }

  usePrint({
    orderId,
    customerId,
    place,
    sourceId,
    artworkAssetId,
  }: Parameters<RingEngravingRepository['usePrint']>[0]) {
    return this.prisma.$transaction(async (tx) => {
      await lockOrderRow(tx, orderId);
      const {
        prints: [print],
      } = await requireOpenPrints(tx, { orderId, customerId, places: [place] });
      // Deleted while it was drawn: the customer does not want it any more.
      const source = await tx.engraving_sources.findFirst({
        where: activePrint(customerId, sourceId),
        select: { id: true },
      });
      if (!source) {
        throw refusal(RING_ENGRAVING_REASONS.CHANGED);
      }
      const now = new Date();
      await givePrint(tx, print, { sourceId, artworkAssetId }, now);
      await touchOrder(tx, {
        orderId,
        customerId,
        now,
        action: 'ORDER_FINGERPRINT_CHOSEN',
        changes: {
          ...placeOf(place),
          engraving_source_id: [print.sourceId ?? null, sourceId],
        },
      });
      return print.artworkAssetId;
    });
  }

  async isArtworkUsed(assetId: string): Promise<boolean> {
    const engraving = await this.prisma.ring_engravings.findFirst({
      where: { artwork_asset_id: assetId },
      select: { id: true },
    });
    return engraving !== null;
  }

  confirm({
    token,
    ...ring
  }: CustomerRing & { readonly token: string }): Promise<{
    order: NoticedOrder;
    becameReady: boolean;
  }> {
    const { orderId, customerId, ringItemId } = ring;
    return this.prisma.$transaction(async (tx) => {
      await lockOrderRow(tx, orderId);
      const { order, status, engravings } = await readRing(tx, ring);
      const waiting = engravings.filter((item) => item.status !== 'CONFIRMED');
      if (waiting.length > 0 && status !== 'PROCESSING') {
        throw refusal(RING_ENGRAVING_REASONS.ORDER_NOT_PROCESSING);
      }
      const current = engravingTokenOf(engravings);
      if (current === undefined) {
        throw refusal(RING_ENGRAVING_REASONS.CONTENT_MISSING);
      }
      if (current !== token) throw refusal(RING_ENGRAVING_REASONS.CHANGED);
      if (waiting.length === 0) return { order, becameReady: false };
      const now = new Date();
      await tx.ring_engravings.updateMany({
        where: { id: { in: waiting.map(({ id }) => id) } },
        data: {
          status: 'CONFIRMED' satisfies RingEngravingStatus,
          confirmed_at: now,
          updated_at: now,
        },
      });
      await touchOrder(tx, {
        orderId,
        customerId,
        now,
        action: 'ORDER_ENGRAVING_CONFIRMED',
        changes: {
          ring_item_id: [ringItemId, ringItemId],
          engraving_status: ['WAITING_CONFIRM', 'CONFIRMED'],
        },
      });
      return { order, becameReady: await isRingReady(tx, ringItemId) };
    });
  }

  retake({
    orderId,
    customerId,
    place,
  }: Parameters<RingEngravingRepository['retake']>[0]) {
    return this.prisma.$transaction(async (tx) => {
      await lockOrderRow(tx, orderId);
      const {
        prints: [print],
      } = await requireOpenPrints(tx, { orderId, customerId, places: [place] });
      if (print.sourceId === undefined) return undefined;
      const now = new Date();
      await tx.ring_engravings.update({
        where: { id: print.engravingId },
        data: {
          status: 'WAITING_CONTENT' satisfies RingEngravingStatus,
          engraving_source_id: null,
          artwork_asset_id: null,
          updated_at: now,
        },
      });
      await touchOrder(tx, {
        orderId,
        customerId,
        now,
        action: 'ORDER_FINGERPRINT_REMOVED',
        changes: {
          ...placeOf(place),
          engraving_source_id: [print.sourceId, null],
        },
      });
      return print.artworkAssetId;
    });
  }

  async listWaiting(
    before: Date,
    limit: number,
    afterId?: string,
  ): Promise<WaitingOrder[]> {
    const next = afterId
      ? Prisma.sql`AND o.id > ${afterId}::uuid`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<WaitingRow[]>`
      SELECT o.id, o.order_code, o.customer_id,
        bool_or(e.engraving_source_id IS NULL) AS is_print_missing,
        greatest(max(p.paid_at), max(e.updated_at)) AS since
      FROM ordering.orders o
      JOIN ordering.payments p
        ON p.order_id = o.id AND p.payment_type = 'DEPOSIT' AND p.status = 'SUCCEEDED'
      JOIN ordering.ring_items r ON r.order_id = o.id
      JOIN personalization.ring_engravings e
        ON e.ring_item_id = r.id AND e.status <> 'CONFIRMED'
      WHERE o.status = 'PROCESSING' ${next}
      GROUP BY o.id
      HAVING greatest(max(p.paid_at), max(e.updated_at)) <= ${before}
      ORDER BY o.id
      LIMIT ${limit}`;
    return rows.map((row) => ({
      orderId: row.id,
      orderCode: row.order_code,
      customerId: row.customer_id,
      isPrintMissing: row.is_print_missing,
      since: row.since,
    }));
  }
}

const activePrint = (customerId: string, sourceId: string) =>
  ({
    id: sourceId,
    customer_id: customerId,
    source_type: 'FINGERPRINT',
    deleted_at: null,
  }) satisfies Prisma.engraving_sourcesWhereInput;

async function readRing(
  client: V3Client,
  { orderId, customerId, ringItemId }: CustomerRing,
): Promise<{
  order: NoticedOrder;
  status: string;
  engravings: StoredEngraving[];
}> {
  const order = await client.orders.findFirst({
    where: { id: orderId, customer_id: customerId },
    select: {
      order_code: true,
      status: true,
      ring_items: {
        where: { id: ringItemId },
        select: {
          ring_engravings: { include: PARTS, orderBy: { zone_code: 'asc' } },
        },
      },
    },
  });
  if (!order) throw refusal(ORDER_REASONS.NOT_FOUND);
  const [ring] = order.ring_items;
  if (!ring) throw refusal(ORDER_REASONS.RING_NOT_FOUND);
  return {
    order: { orderId, orderCode: order.order_code, customerId },
    status: order.status,
    engravings: ring.ring_engravings.map(toEngraving),
  };
}

function toEngraving(row: EngravingRow): StoredEngraving {
  const { engraving_sources: source } = row;
  return {
    id: row.id,
    engravingType: row.engraving_type as PricedEngravingType,
    zoneCode: row.zone_code,
    status: row.status as RingEngravingStatus,
    text: row.text_content ?? undefined,
    config: (row.engraving_config ?? {}) as EngravingConfig,
    sourceId: row.engraving_source_id ?? undefined,
    sourceName: source && !source.deleted_at ? source.name : undefined,
    artworkAssetId: row.artwork_asset_id ?? undefined,
    confirmedAt: row.confirmed_at ?? undefined,
  };
}

function placeOf({ ringItemId, zoneCode }: PrintPlace) {
  return {
    ring_item_id: [ringItemId, ringItemId],
    zone_code: [zoneCode, zoneCode],
  };
}

/** The staff see in the order what the customer did. */
async function touchOrder(
  tx: Prisma.TransactionClient,
  change: {
    readonly orderId: string;
    readonly customerId: string;
    readonly now: Date;
    readonly action: string;
    readonly changes: Prisma.InputJsonObject;
  },
): Promise<void> {
  await tx.orders.update({
    where: { id: change.orderId },
    data: { updated_at: change.now },
  });
  await recordAudit(tx, {
    actorUserId: change.customerId,
    action: change.action,
    entityType: 'orders',
    entityId: change.orderId,
    changes: change.changes,
  });
}
