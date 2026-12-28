import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { DeliveryPickupFallbackReason } from '@app/contracts';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { MaintenanceUseCases } from '../../../after-sales/maintenance/application/maintenance.use-cases';
import { ExperienceMemoryActivationAdapter } from './experience-memory-activation.adapter';

interface HandoverJob {
  id: string;
  orderId: string;
  ringItemId: string;
  handoverId: string;
  deliveryId?: string;
  /** payload_json->>'notice' of the event: DECLINE_LIMIT marks the 04b decline limit. */
  notice?: string | null;
  eventType:
    | 'DELIVERY_COMPLETION_PENDING'
    | 'MEMORY_ACTIVATION_PENDING'
    | 'DELIVERY_PICKUP_PENDING';
}

/**
 * B1: the 04b decline limit writes `notice: DECLINE_LIMIT` on its DELIVERY_PICKUP_PENDING event; the
 * B10 failed-attempt limit writes no notice.
 */
export function pickupFallbackReason(
  notice: string | null | undefined,
): DeliveryPickupFallbackReason {
  return notice === 'DECLINE_LIMIT'
    ? 'DELIVERY_DECLINES_EXHAUSTED'
    : 'DELIVERY_ATTEMPTS_EXHAUSTED';
}

@Injectable()
export class HandoverFollowUpWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(HandoverFollowUpWorker.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    private readonly prisma: LegacyPrismaService,
    private readonly memory: ExperienceMemoryActivationAdapter,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly maintenance: MaintenanceUseCases,
  ) {}

  onApplicationBootstrap() {
    this.schedule(0);
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(delay: number) {
    if (!this.stopped)
      this.timer = setTimeout(() => void this.drain(), delay).unref();
  }

  private async drain() {
    try {
      const jobs = await this.prisma.$queryRaw<HandoverJob[]>`
        WITH due AS (
          SELECT id FROM fulfillment.fulfillment_events
          WHERE (event_type IN ('DELIVERY_COMPLETION_PENDING', 'DELIVERY_PICKUP_PENDING') OR
            (${this.memory.isConfigured} AND event_type = 'MEMORY_ACTIVATION_PENDING'))
            AND processed_at IS NULL AND due_at <= now()
          ORDER BY due_at
          LIMIT 10
          FOR UPDATE SKIP LOCKED
        )
        UPDATE fulfillment.fulfillment_events e
          SET due_at = now() + interval '2 minutes'
        FROM due WHERE e.id = due.id
        RETURNING e.id, e.order_id AS "orderId",
          e.event_type AS "eventType",
          e.delivery_id AS "deliveryId",
          e.payload_json->>'notice' AS "notice",
          e.payload_json->>'ringItemId' AS "ringItemId",
          e.payload_json->>'handoverId' AS "handoverId"
      `;
      for (const { id, eventType, deliveryId, notice, ...request } of jobs) {
        if (this.stopped) break;
        try {
          if (eventType === 'DELIVERY_PICKUP_PENDING' && deliveryId) {
            await this.orders.switchReturnedDeliveryToPickup({
              orderId: request.orderId,
              deliveryId,
              reason: pickupFallbackReason(notice),
            });
          } else if (eventType === 'DELIVERY_COMPLETION_PENDING') {
            await this.orders.complete(request);
            await this.maintenance.activateAfterHandover(
              request.orderId,
              request.handoverId,
            );
          } else {
            const activation = await this.memory.activate(request);
            if (!activation.activated) {
              // Final answer (the order-not-completed case is a 409 that lands in the
              // catch below and is retried). Done, but leave a trace of why.
              this.logger.warn('Memory activation skipped', {
                orderId: request.orderId,
                reason: activation.reason ?? 'UNSPECIFIED',
              });
            }
            await this.prisma.$executeRaw`
              UPDATE fulfillment.fulfillment_events
              SET processed_at = now(),
                payload_json = payload_json || jsonb_build_object(
                  'memoryActivationResult', ${activation.activated ? 'SUCCEEDED' : 'FAILED'}::text,
                  'memoryActivationReason', ${activation.reason ?? null}::text
                )
              WHERE id = ${id}::uuid AND processed_at IS NULL
            `;
            continue;
          }
          await this.prisma.fulfillment_events.update({
            where: { id },
            data: { processed_at: new Date() },
          });
        } catch (error: unknown) {
          this.logger.warn('Handover follow-up will be retried', {
            orderId: request.orderId,
            eventType,
            errorType: error instanceof Error ? error.name : 'unknown',
          });
        }
      }
    } catch (error: unknown) {
      this.logger.error('Handover follow-up queue is unavailable', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
    } finally {
      this.schedule(30_000);
    }
  }
}
