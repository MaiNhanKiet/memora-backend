import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  CreateWorkOrderRequest,
  AssignWorkOrderRequest,
  ListAssignedWorkOrdersRequest,
} from '@app/contracts';
import { CommerceOrderMilestonesClient } from '../../../../grpc/commerce-order-milestones.client';
import {
  WORK_ORDER_REPOSITORY,
  JEWELER_AUTHORIZATION,
  PRODUCTION_MATERIALS,
  type WorkOrderRepository,
  type ProductionMaterials,
  type JewelerAuthorization,
} from './work-order.repository';

@Injectable()
export class WorkOrderPlanningUseCases {
  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    private readonly orders: CommerceOrderMilestonesClient,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
    @Inject(JEWELER_AUTHORIZATION) private readonly iam: JewelerAuthorization,
  ) {}

  async create(request: CreateWorkOrderRequest, managerId: string) {
    const { orderId, ringItemId, routeId, actor } = request;
    if (![orderId, ringItemId, routeId].every((id) => isUUID(id)))
      throw new BadRequestException('Invalid Work Order inputs');
    const context = await this.orders.getProductionContext(orderId);
    const ring = context.items?.find((item) => item.ringItemId === ringItemId);
    if (
      !ring ||
      !['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'].includes(context.status)
    ) {
      throw new ConflictException(
        'Order must be authorized before creating a Work Order',
      );
    }
    const input = await this.workOrders.prepare(
      orderId,
      context.finalConfirmationId,
      ring,
      routeId,
      managerId,
    );
    const { allocations } = await this.materials.allocate({
      actor,
      orderId,
      ringItemId,
      ringItemVersionId: ring.ringItemVersionId,
      attemptId: input.attemptId,
      lockId: input.lockId,
    });
    return this.workOrders.plan(input, allocations ?? [], managerId);
  }

  async assign(
    { workOrderId, jewelerUserId, reason }: AssignWorkOrderRequest,
    managerId: string,
  ) {
    if (
      !isUUID(workOrderId) ||
      !isUUID(jewelerUserId) ||
      (reason?.length ?? 0) > 1000
    )
      throw new BadRequestException('Invalid assignment');
    await this.iam.requireEligible(jewelerUserId);
    return this.workOrders.assign(
      workOrderId,
      jewelerUserId,
      managerId,
      reason?.trim() || undefined,
    );
  }

  list(
    { status, page, limit }: ListAssignedWorkOrdersRequest,
    jewelerId: string,
  ) {
    if (
      (status && !['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'].includes(status)) ||
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid assigned Work Order filters');
    }
    return this.workOrders.list(jewelerId, status, page, limit);
  }

  get(workOrderId: string, jewelerId: string) {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    return this.workOrders.get(workOrderId, jewelerId);
  }
}
