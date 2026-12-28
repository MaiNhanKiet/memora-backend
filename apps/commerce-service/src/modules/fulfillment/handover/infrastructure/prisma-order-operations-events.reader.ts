import { Injectable } from '@nestjs/common';
import type { OrderOperationsEvent } from '@app/contracts';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { OrderOperationsEventsReader } from '../application/order-operations-events';

/**
 * Production Lock, Final QC results, delivery attempts and handover receipts of one order.
 * Codes and times only: no personal data, no notes.
 */
@Injectable()
export class PrismaOrderOperationsEventsReader implements OrderOperationsEventsReader {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async read(orderId: string): Promise<OrderOperationsEvent[]> {
    const [locks, qcs, deliveries, handovers] = await Promise.all([
      this.prisma.design_locks.findMany({
        where: { order_id: orderId },
        select: { locked_at: true, lock_version: true },
      }),
      this.prisma.qc_results.findMany({
        where: { work_orders: { order_id: orderId } },
        select: { inspected_at: true, result: true, qc_type: true },
      }),
      this.prisma.deliveries.findMany({
        where: { order_id: orderId, claim_id: null },
        select: {
          attempt_no: true,
          out_for_delivery_at: true,
          failed_at: true,
          failure_reason: true,
          delivered_at: true,
        },
      }),
      this.prisma.handover_records.findMany({
        where: { order_id: orderId },
        select: { completed_at: true, handover_type: true },
      }),
    ]);
    const events: OrderOperationsEvent[] = [];
    for (const lock of locks)
      events.push({
        at: lock.locked_at.toISOString(),
        type: 'PRODUCTION_LOCKED',
        detail: `v${lock.lock_version}`,
      });
    for (const qc of qcs)
      events.push({
        at: qc.inspected_at.toISOString(),
        type: qc.result === 'PASS' ? 'QC_PASSED' : 'QC_FAILED',
        actorRole: 'MANAGER',
        detail: qc.qc_type,
      });
    for (const delivery of deliveries) {
      const attempt = `ATTEMPT_${delivery.attempt_no}`;
      if (delivery.out_for_delivery_at)
        events.push({
          at: delivery.out_for_delivery_at.toISOString(),
          type: 'OUT_FOR_DELIVERY',
          actorRole: 'SHIPPER',
          detail: attempt,
        });
      if (delivery.failed_at)
        events.push({
          at: delivery.failed_at.toISOString(),
          type: 'DELIVERY_FAILED',
          actorRole: 'SHIPPER',
          detail: delivery.failure_reason ?? attempt,
        });
      if (delivery.delivered_at)
        events.push({
          at: delivery.delivered_at.toISOString(),
          type: 'DELIVERED',
          actorRole: 'SHIPPER',
          detail: attempt,
        });
    }
    for (const handover of handovers)
      events.push({
        at: handover.completed_at.toISOString(),
        type: 'HANDED_OVER',
        detail: handover.handover_type,
      });
    return events;
  }
}
