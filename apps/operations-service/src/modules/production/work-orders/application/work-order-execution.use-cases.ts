import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { CompleteWorkOrderStepRequest } from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  WORK_ORDER_REPOSITORY,
  PRODUCTION_MATERIALS,
  type WorkOrderRepository,
  type ProductionMaterials,
} from './work-order.repository';

@Injectable()
export class WorkOrderExecutionUseCases {
  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
  ) {}

  async start(workOrderId: string, jewelerId: string) {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    // A claim Work Order is gated by its claim; the completed sales order is never touched.
    const claim = await this.workOrders.findClaimWorkOrder(
      workOrderId,
      jewelerId,
    );
    if (claim) {
      this.assertClaimInProgress(claim.status);
      return this.workOrders.start(workOrderId, jewelerId);
    }
    const correction = await this.workOrders.findCorrectionStartTarget(
      workOrderId,
      jewelerId,
    );
    if (correction) {
      const order = await this.orders.getContext(correction.orderId);
      if (
        (!correction.started && order.status !== 'IN_PRODUCTION') ||
        !order.allNone ||
        order.fulfillmentMode !== 'PICKUP' ||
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
    return { ...work, orderStatus: order.status };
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
    if (step.claim) {
      this.assertClaimInProgress(step.claim.status);
    } else {
      const context = await this.orders.getProductionContext(step.orderId);
      if (context.status !== 'IN_PRODUCTION')
        throw new ConflictException(
          'Synchronize Work Order start before completing steps',
        );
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

  private assertClaimInProgress(claimStatus: string) {
    if (claimStatus !== 'RESOLUTION_IN_PROGRESS') {
      throw new ConflictException(
        'The claim no longer permits this Work Order',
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
    if (claim) this.assertClaimInProgress(claim.status);
    // The repository moves the attempt to AWAITING_QC for sales and claim Work Orders alike.
    return this.workOrders.complete(workOrderId, jewelerId);
  }
}
