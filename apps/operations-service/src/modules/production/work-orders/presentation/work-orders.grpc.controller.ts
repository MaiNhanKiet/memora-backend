import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  WORK_ORDERS_SERVICE_NAME,
  type WorkOrdersServiceHandler,
  type CreateWorkOrderRequest,
  type AssignWorkOrderRequest,
  type AuthorizeLaserExecutionRequest,
  type ListWorkOrderPlanningOptionsRequest,
  type PreviewWorkOrderRequest,
  type RecordLaserExecutionRequest,
  type GetMaterialAllocationProofRequest,
  type ListAssignedWorkOrdersRequest,
  type ListWorkOrderHistoryRequest,
  type ListManagedWorkOrdersRequest,
  type ReportProductionExceptionRequest,
  type WorkOrderActorRequest,
  type CompleteWorkOrderStepRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { WorkOrderLaserUseCases } from '../application/work-order-laser.use-cases';
import { WorkOrderPlanningUseCases } from '../application/work-order-planning.use-cases';
import { WorkOrderExecutionUseCases } from '../application/work-order-execution.use-cases';
import { WorkOrderManagementUseCases } from '../application/work-order-management.use-cases';
import { JewelerWorkReadsUseCases } from '../application/jeweler-work-reads.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class WorkOrdersGrpcController implements WorkOrdersServiceHandler {
  constructor(
    private readonly planning: WorkOrderPlanningUseCases,
    private readonly laser: WorkOrderLaserUseCases,
    private readonly execution: WorkOrderExecutionUseCases,
    private readonly management: WorkOrderManagementUseCases,
    private readonly reads: JewelerWorkReadsUseCases,
  ) {}

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'ListWorkOrderPlanningOptions')
  listWorkOrderPlanningOptions(request: ListWorkOrderPlanningOptionsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.planning.listPlanningOptions(request);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'AuthorizeLaserExecution')
  authorizeLaserExecution(request: AuthorizeLaserExecutionRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.laser.authorize(request, actor.userId);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'RecordLaserExecution')
  recordLaserExecution(request: RecordLaserExecutionRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.laser.record(request, actor.userId);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'CreateWorkOrder')
  createWorkOrder(request: CreateWorkOrderRequest) {
    return this.planning.create(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'PreviewWorkOrder')
  previewWorkOrder(request: PreviewWorkOrderRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.planning.preview(request);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'GetMaterialAllocationProof')
  getMaterialAllocationProof(request: GetMaterialAllocationProofRequest) {
    return this.planning.getMaterialAllocationProof(request.attemptId);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'AssignWorkOrder')
  assignWorkOrder(request: AssignWorkOrderRequest) {
    return this.planning.assign(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'ListAssignedWorkOrders')
  listAssignedWorkOrders(request: ListAssignedWorkOrdersRequest) {
    return this.planning.list(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'GetAssignedWorkOrder')
  getAssignedWorkOrder(request: WorkOrderActorRequest) {
    return this.planning.get(
      request.workOrderId,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'StartWorkOrder')
  startWorkOrder(request: WorkOrderActorRequest) {
    return this.execution.start(
      request.workOrderId,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'CompleteWorkOrderStep')
  completeWorkOrderStep(request: CompleteWorkOrderStepRequest) {
    return this.execution.completeStep(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'CompleteWorkOrder')
  completeWorkOrder(request: WorkOrderActorRequest) {
    return this.execution.complete(
      request.workOrderId,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'ListManagedWorkOrders')
  listManagedWorkOrders(request: ListManagedWorkOrdersRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.management.list(request);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'GetManagedWorkOrder')
  getManagedWorkOrder(request: WorkOrderActorRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.management.get(request.workOrderId);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'ReportProductionException')
  reportProductionException(request: ReportProductionExceptionRequest) {
    const reporter = requireUserActor(parseVerifiedActor(request.actor));
    return this.management.report(request, reporter.userId);
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'GetAssignedWorkOrderMaterials')
  getAssignedWorkOrderMaterials(request: WorkOrderActorRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.reads.materialsOf(
      request.workOrderId,
      request.actor,
      actor.userId,
    );
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'ListWorkOrderHistory')
  listWorkOrderHistory(request: ListWorkOrderHistoryRequest) {
    return this.reads.history(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(WORK_ORDERS_SERVICE_NAME, 'GetWorkOrderHistory')
  getWorkOrderHistory(request: WorkOrderActorRequest) {
    return this.reads.historyDetail(
      request.workOrderId,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
}
