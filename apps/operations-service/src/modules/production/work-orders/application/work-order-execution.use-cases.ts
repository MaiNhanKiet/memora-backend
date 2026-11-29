import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { CompleteWorkOrderStepRequest } from '@app/contracts';
import { CommerceOrderMilestonesClient } from '../../../../grpc/commerce-order-milestones.client';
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
    private readonly orders: CommerceOrderMilestonesClient,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
  ) {}

  async start(workOrderId: string, jewelerId: string) {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    const rework = await this.workOrders.findReworkStartTarget(
      workOrderId,
      jewelerId,
    );
    if (rework) {
      const order = await this.orders.getContext(rework.orderId);
      if (
        (!rework.started && order.status !== 'IN_PRODUCTION') ||
        !order.allNone ||
        order.fulfillmentMode !== 'PICKUP' ||
        order.finalConfirmationId !== rework.finalConfirmationId ||
        !order.items?.some(
          (item) =>
            item.ringItemId === rework.ringItemId &&
            item.ringItemVersionId === rework.ringItemVersionId,
        )
      ) {
        throw new ConflictException(
          'Order no longer permits the repair Work Order',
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
    const context = await this.orders.getProductionContext(step.orderId);
    if (context.status !== 'IN_PRODUCTION')
      throw new ConflictException(
        'Synchronize Work Order start before completing steps',
      );
    if (step.materials.length) {
      const allocationIds = step.materials.map(
        (material) => material.allocationId,
      );
      const { allocations } = await this.materials.consume({
        actor,
        orderId: step.orderId,
        ringItemId: step.ringItemId,
        attemptId: step.attemptId,
        allocationIds,
      });
      if (
        allocations?.length !== allocationIds.length ||
        step.materials.some(
          (expected) =>
            !allocations.some(
              (actual) =>
                actual.allocationId === expected.allocationId &&
                actual.kind === expected.kind &&
                actual.quantity === expected.quantity,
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

  complete(workOrderId: string, jewelerId: string) {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    return this.workOrders.complete(workOrderId, jewelerId);
  }
}
