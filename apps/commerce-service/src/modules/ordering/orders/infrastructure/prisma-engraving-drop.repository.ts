import { Injectable } from '@nestjs/common';
import { ORDER_REASONS, RING_ENGRAVING_REASONS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  readStoredLines,
  toStoredLines,
} from '../../../shared/ring-designs/price-lines-json';
import { refundableOf } from '../../shared/domain/refundable';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { openRefund, toStored } from '../../shared/infrastructure/open-refund';
import type { StoredSnapshot } from '../../shared/infrastructure/stored-order-json';
import type {
  EngravingDrop,
  EngravingDropRepository,
} from '../application/engraving-drop.repository';
import { priceWithout } from '../domain/engraving-drop';

@Injectable()
export class PrismaEngravingDropRepository implements EngravingDropRepository {
  constructor(private readonly prisma: PrismaService) {}

  drop({
    orderId,
    ringItemId,
    zoneCode,
    reason,
    actorUserId,
    now,
  }: EngravingDrop): ReturnType<EngravingDropRepository['drop']> {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, orderId);
      if (order.status !== 'PROCESSING') {
        return { refused: RING_ENGRAVING_REASONS.ORDER_NOT_PROCESSING };
      }
      const rings = await tx.ring_items.findMany({
        where: { order_id: orderId },
        include: { ring_engravings: { where: { zone_code: zoneCode } } },
      });
      const ring = rings.find(({ id }) => id === ringItemId);
      if (!ring) return { refused: ORDER_REASONS.RING_NOT_FOUND };
      const [engraving] = ring.ring_engravings;
      if (!engraving) return { refused: RING_ENGRAVING_REASONS.NOT_FOUND };
      if (engraving.engraving_type !== 'FINGERPRINT') {
        return { refused: RING_ENGRAVING_REASONS.NOT_A_FINGERPRINT };
      }
      if (engraving.status === 'CONFIRMED') {
        return { refused: RING_ENGRAVING_REASONS.CONFIRMED };
      }

      const priceSnapshot = ring.price_snapshot as Prisma.JsonObject;
      const price = priceWithout(
        {
          lines: readStoredLines(priceSnapshot.lines),
          totalVnd: ring.price_vnd,
        },
        'FINGERPRINT',
      );
      const totalVnd = rings.reduce(
        (sum, { id, price_vnd }) =>
          sum + (id === ringItemId ? price.totalVnd : price_vnd),
        order.delivery_fee_vnd + order.extra_fee_vnd,
      );
      const overpaidVnd = refundableOf(toStored(payments)) - totalVnd;
      if (overpaidVnd > 0n && price.totalVnd < ring.price_vnd) {
        // First, because it writes nothing when it refuses.
        const refund = await openRefund(tx, {
          orderId,
          payments,
          amountVnd: overpaidVnd,
          // The order goes on, so this is not the refund of a cancel.
          limitVnd: overpaidVnd,
          reason,
          actorUserId,
          now,
        });
        if ('refused' in refund) return refund;
      }

      const design = ring.design_snapshot as unknown as StoredSnapshot;
      await tx.ring_engravings.delete({ where: { id: engraving.id } });
      await tx.ring_items.update({
        where: { id: ringItemId },
        data: {
          price_vnd: price.totalVnd,
          price_snapshot: {
            ...priceSnapshot,
            lines: toStoredLines(price.lines),
            total_vnd: Number(price.totalVnd),
          },
          design_snapshot: {
            ...(ring.design_snapshot as Prisma.JsonObject),
            engravings: design.engravings.filter(
              ({ zone }) => zone !== zoneCode,
            ),
          },
          updated_at: now,
        },
      });
      await tx.orders.update({
        where: { id: orderId },
        data: { updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_ENGRAVING_DROPPED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          item_no: [ring.item_no, ring.item_no],
          zone_code: [zoneCode, null],
          engraving_type: [engraving.engraving_type, null],
          engraving_status: [engraving.status, null],
          engraving_source_id: [engraving.engraving_source_id, null],
          ring_price_vnd: [Number(ring.price_vnd), Number(price.totalVnd)],
          customer_agreed: [null, true],
          reason: [null, reason],
        },
      });
      return { artworkAssetId: engraving.artwork_asset_id ?? undefined };
    });
  }
}
