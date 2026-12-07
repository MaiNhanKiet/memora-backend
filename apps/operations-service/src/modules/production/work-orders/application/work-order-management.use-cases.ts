import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  PRODUCTION_INCIDENT_TYPES,
  WORK_ORDER_STATUSES,
  type ListManagedWorkOrdersRequest,
  type ReportProductionExceptionRequest,
  type ReportProductionExceptionResponse,
  type ResolveProductionExceptionRequest,
  type ResumeProductionExceptionResponse,
} from '@app/contracts';
import {
  ENGRAVING_ASSET_PORT,
  type EngravingAssetPort,
} from '../../../personalization/placement/application/engraving-asset.port';
import { withEngravingUrl } from './work-order-engraving';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  matchesIncidentReport,
  matchesIncidentResolution,
  WORK_ORDER_REPOSITORY,
  type ProductionIncidentRecord,
  type ProductionIncidentTarget,
  type WorkOrderRepository,
} from './work-order.repository';

@Injectable()
export class WorkOrderManagementUseCases {
  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(ENGRAVING_ASSET_PORT)
    private readonly engraving: EngravingAssetPort,
  ) {}

  list(request: ListManagedWorkOrdersRequest) {
    const { status, jewelerId, hasOpenIncident, page, limit } = request;
    const { orderId, ringItemId, productionAttemptId } = request;
    if (
      (status !== undefined && !WORK_ORDER_STATUSES.includes(status)) ||
      (jewelerId !== undefined && !isUUID(jewelerId)) ||
      [orderId, ringItemId, productionAttemptId].some(
        (id) => id !== undefined && !isUUID(id),
      ) ||
      (hasOpenIncident !== undefined && typeof hasOpenIncident !== 'boolean') ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger((page - 1) * limit)
    ) {
      throw new BadRequestException('Invalid Work Order filters');
    }
    return this.workOrders.listManaged({
      status,
      jewelerId: jewelerId?.toLowerCase(),
      orderId: orderId?.toLowerCase(),
      ringItemId: ringItemId?.toLowerCase(),
      productionAttemptId: productionAttemptId?.toLowerCase(),
      hasOpenIncident,
      page,
      limit,
    });
  }

  async get(workOrderId: string) {
    if (!isUUID(workOrderId)) {
      throw new BadRequestException('Invalid Work Order id');
    }
    return withEngravingUrl(
      await this.workOrders.getManaged(workOrderId.toLowerCase()),
      this.engraving,
    );
  }

  async report(
    request: ReportProductionExceptionRequest,
    jewelerId: string,
  ): Promise<ReportProductionExceptionResponse> {
    const { workOrderId, stepId, requestId, exceptionType } = request;
    const evidence = request.evidence?.trim();
    if (
      !isUUID(workOrderId) ||
      !isUUID(stepId) ||
      !isUUID(requestId, '4') ||
      !PRODUCTION_INCIDENT_TYPES.includes(exceptionType) ||
      !evidence ||
      evidence.length > 1000
    ) {
      throw new BadRequestException('Invalid production incident report');
    }
    const input = {
      workOrderId: workOrderId.toLowerCase(),
      stepId: stepId.toLowerCase(),
      requestId: requestId.toLowerCase(),
      exceptionType,
      evidence,
      jewelerId: jewelerId.toLowerCase(),
    };
    const target = await this.workOrders.getIncidentTarget(
      input.workOrderId,
      input.jewelerId,
    );
    const existing = await this.workOrders.findIncident(input.requestId);
    if (existing) {
      if (!matchesIncidentReport(existing, input)) {
        throw new ConflictException(
          'The incident request ID is already in use',
        );
      }
      return this.reportResult(existing);
    }
    await this.assertCurrentProduction(target);
    return this.reportResult(
      await this.workOrders.reportIncident(input, target),
    );
  }

  async resume(
    request: ResolveProductionExceptionRequest,
    managerId: string,
  ): Promise<ResumeProductionExceptionResponse> {
    const reason = request.reason?.trim();
    const stoneDecisions = request.certifiedStoneDecisions;
    if (
      request.decision !== 'RESUME' ||
      stoneDecisions?.length ||
      !isUUID(request.exceptionId) ||
      !reason ||
      reason.length > 1000
    ) {
      throw new BadRequestException('Invalid production incident resolution');
    }
    const existing = await this.workOrders.findIncident(
      request.exceptionId.toLowerCase(),
    );
    if (!existing) throw new NotFoundException('Production incident not found');
    const input = {
      exceptionId: existing.exceptionId,
      workOrderId: existing.workOrderId,
      managerId: managerId.toLowerCase(),
      reason,
    };
    if (existing.reportedBy === input.managerId) {
      throw new ForbiddenException('A second person must resolve the incident');
    }
    if (existing.status === 'RESOLVED') {
      if (!matchesIncidentResolution(existing, input)) {
        throw new ConflictException(
          'The production incident is already resolved',
        );
      }
      return this.resumeResult(existing);
    }
    const target = await this.workOrders.getIncidentTarget(input.workOrderId);
    await this.assertCurrentProduction(target);
    return this.resumeResult(
      await this.workOrders.resolveIncident(input, target),
    );
  }

  private async assertCurrentProduction(target: ProductionIncidentTarget) {
    const order = await this.orders.getProductionContext(target.orderId);
    if (
      order.status !== 'IN_PRODUCTION' ||
      order.finalConfirmationId !== target.finalConfirmationId ||
      !order.items?.some(
        (ring) =>
          ring.ringItemId === target.ringItemId &&
          ring.ringItemVersionId === target.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'The Work Order is outside current production',
      );
    }
  }

  private reportResult({
    exceptionId,
    workOrderId,
    stepId,
    status,
    createdAt,
  }: ProductionIncidentRecord): ReportProductionExceptionResponse {
    return { exceptionId, workOrderId, stepId, status, createdAt };
  }

  private resumeResult(
    incident: ProductionIncidentRecord,
  ): ResumeProductionExceptionResponse {
    if (!incident.resolvedAt || incident.status !== 'RESOLVED') {
      throw new ConflictException('The incident resolution is incomplete');
    }
    return {
      exceptionId: incident.exceptionId,
      workOrderId: incident.workOrderId,
      stepId: incident.stepId,
      decision: 'RESUME',
      status: incident.status,
      resolvedAt: incident.resolvedAt,
    };
  }
}
