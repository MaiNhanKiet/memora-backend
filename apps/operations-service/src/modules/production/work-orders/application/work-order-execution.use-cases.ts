import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CLAIM_RESOLUTION_REPOSITORY,
  type ClaimResolutionRepository,
} from '../../../after-sales/claims/application/claim-resolution.repository';
import type { CompleteWorkOrderStepRequest } from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  claimCustodyAllowsWork,
  isServiceQuotePaid,
  requiresPaidServiceQuote,
} from './claim-work-context';
import {
  WORK_ORDER_REPOSITORY,
  PRODUCTION_MATERIALS,
  type WorkOrderRepository,
  type ProductionMaterials,
} from './work-order.repository';

@Injectable()
export class WorkOrderExecutionUseCases {
  private readonly logger = new Logger(WorkOrderExecutionUseCases.name);

  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    @Inject(CLAIM_RESOLUTION_REPOSITORY)
    private readonly claims: ClaimResolutionRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
  ) {}

  async start(workOrderId: string, jewelerId: string) {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    const claimId = await this.workOrders.findClaimWorkOrder(
      workOrderId,
      jewelerId,
    );
    if (claimId) {
      await this.requireClaimWork(claimId, jewelerId);
      const work = await this.workOrders.start(workOrderId, jewelerId);
      return { ...work, orderStatus: 'COMPLETED' };
    }
    const correction = await this.workOrders.findCorrectionStartTarget(
      workOrderId,
      jewelerId,
    );
    if (correction) {
      const order = await this.orders.getContext(correction.orderId);
      // Any confirmed order (NONE, FP or SW; PICKUP or DELIVERY) may run its correction.
      if (
        (!correction.started && order.status !== 'IN_PRODUCTION') ||
        (!correction.handoverRecovery &&
          order.fulfillmentMode !== 'PICKUP' &&
          order.fulfillmentMode !== 'DELIVERY') ||
        order.finalConfirmationId !== correction.finalConfirmationId ||
        !order.items?.some(
          (item) =>
            item.ringItemId === correction.ringItemId &&
            item.ringItemVersionId === correction.ringItemVersionId,
        )
      ) {
        throw new ConflictException(
          'Order no longer permits the correction Work Order',
        );
      }
      const work = await this.workOrders.start(workOrderId, jewelerId, true);
      return { ...work, orderStatus: order.status };
    }
    const work = await this.workOrders.start(workOrderId, jewelerId);
    const order = await this.orders.markProductionStarted({
      orderId: work.orderId,
      workOrderId,
    });
    if (order.status === 'IN_PRODUCTION') {
      await this.queueInProductionNotice(work.orderId);
    }
    return { ...work, orderStatus: order.status };
  }

  /**
   * Best effort after both commits (Work Order start, Commerce IN_PRODUCTION): a failure is logged
   * and never fails the start; the next start of a Work Order of the order queues it again.
   */
  private async queueInProductionNotice(orderId: string): Promise<void> {
    try {
      await this.workOrders.recordOrderInProduction(orderId);
    } catch (error: unknown) {
      this.logger.warn(
        `ORDER_IN_PRODUCTION notice not queued for order ${orderId}: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
    }
  }

  async completeStep(request: CompleteWorkOrderStepRequest, jewelerId: string) {
    const { workOrderId, stepId, result, note, actor } = request;
    if (
      !isUUID(workOrderId) ||
      !isUUID(stepId) ||
      result !== 'SUCCESS' ||
      (note?.length ?? 0) > 1000
    ) {
      throw new BadRequestException(
        'A valid successful production step is required',
      );
    }
    const notes = note?.trim() || undefined;
    const step = await this.workOrders.getStep(
      workOrderId,
      stepId,
      jewelerId,
      notes,
    );
    if (step.completed) return step.completed;
    if (step.claimId) {
      await this.requireClaimWork(step.claimId, jewelerId);
    } else {
      const context = await this.orders.getProductionContext(step.orderId);
      if (context.status !== 'IN_PRODUCTION') {
        throw new ConflictException(
          'Synchronize Work Order start before completing steps',
        );
      }
    }
    if (step.materials.length) {
      const pending = await this.workOrders.beginMaterialStepCompletion(
        workOrderId,
        stepId,
        jewelerId,
        notes,
      );
      if (pending.completed) return pending.completed;
      const allocationIds = pending.materials.map(
        (material) => material.allocationId,
      );
      const { allocations } = await this.materials
        .consume({
          actor,
          orderId: pending.orderId,
          ringItemId: pending.ringItemId,
          attemptId: pending.attemptId,
          claimId: pending.claimId,
          allocationIds,
        })
        .catch(async (error: unknown) => {
          if (pending.firstAttempt && error instanceof ConflictException) {
            await this.workOrders.releaseRejectedMaterialStepCompletion(
              workOrderId,
              stepId,
              jewelerId,
              notes,
            );
          }
          throw error;
        });
      if (
        allocations?.length !== allocationIds.length ||
        pending.materials.some(
          (expected) =>
            !allocations.some(
              (actual) =>
                actual.allocationId === expected.allocationId &&
                actual.kind === expected.kind &&
                actual.quantity === expected.quantity &&
                (!expected.certifiedGemstoneId ||
                  actual.certifiedGemstoneId === expected.certifiedGemstoneId),
            ),
        )
      ) {
        throw new ServiceUnavailableException(
          'Commerce material proof is incomplete',
        );
      }
    }
    return this.workOrders.completeStep(workOrderId, stepId, jewelerId, notes);
  }

  private async requireClaimWork(claimId: string, jewelerId: string) {
    const claim = await this.claims.getContext(claimId);
    // Same gates the jeweler reads in claimContext.blockers (Plan C J-04).
    if (!claimCustodyAllowsWork(claim, jewelerId)) {
      throw new ConflictException(
        'Claim work requires verified jeweler custody',
      );
    }
    if (requiresPaidServiceQuote(claim)) {
      const finance = await this.orders.getClaimFinanceStatus(claimId);
      if (!isServiceQuotePaid(claim, finance))
        throw new ConflictException(
          'The current approved service quote must remain paid',
        );
    }
  }

  async complete(workOrderId: string, jewelerId: string) {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    const claim = await this.workOrders.findClaimWorkOrder(
      workOrderId,
      jewelerId,
    );
    if (claim) await this.requireClaimWork(claim, jewelerId);
    // The repository moves the attempt to AWAITING_QC for sales and claim Work Orders alike.
    return this.workOrders.complete(workOrderId, jewelerId);
  }
}
