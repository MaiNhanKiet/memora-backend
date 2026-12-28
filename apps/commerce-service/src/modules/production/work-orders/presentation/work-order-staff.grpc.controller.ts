import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  WORK_ORDER_STAFF_SERVICE_NAME,
  type JewelerListRequest,
  type JewelerListResponse,
  type PaginatedGrpcResult,
  type ProductionCounts,
  type ProductionCountsRequest,
  type RingToMake,
  type RingToMakeListRequest,
  type WorkOrderAssignRequest,
  type WorkOrderChangeRequest,
  type WorkOrderDetail,
  type WorkOrderListRequest,
  type WorkOrderNoteRequest,
  type WorkOrderRequest,
  type WorkOrderSummary,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { RingsToMakeUseCases } from '../application/rings-to-make.use-cases';
import { WorkOrdersUseCases } from '../application/work-orders.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class WorkOrderStaffGrpcController {
  constructor(
    private readonly rings: RingsToMakeUseCases,
    private readonly workOrders: WorkOrdersUseCases,
  ) {}

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'ListRingsToMake')
  listRingsToMake(
    request: RingToMakeListRequest,
  ): Promise<PaginatedGrpcResult<RingToMake>> {
    return this.rings.list(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'ListJewelers')
  listJewelers(request: JewelerListRequest): Promise<JewelerListResponse> {
    return this.rings.jewelers(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'GetProductionCounts')
  getProductionCounts(
    request: ProductionCountsRequest,
  ): Promise<ProductionCounts> {
    return this.rings.counts(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'AssignWorkOrder')
  assignWorkOrder(request: WorkOrderAssignRequest): Promise<WorkOrderDetail> {
    return this.workOrders.assign(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'ListWorkOrders')
  listWorkOrders(
    request: WorkOrderListRequest,
  ): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    return this.workOrders.list(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'GetWorkOrder')
  getWorkOrder(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.workOrders.get(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'ChangeWorkOrder')
  changeWorkOrder(request: WorkOrderChangeRequest): Promise<WorkOrderDetail> {
    return this.workOrders.change(request);
  }

  @GrpcMethod(WORK_ORDER_STAFF_SERVICE_NAME, 'ResolveWorkOrderIssue')
  resolveWorkOrderIssue(
    request: WorkOrderNoteRequest,
  ): Promise<WorkOrderDetail> {
    return this.workOrders.resolveIssue(request);
  }
}
