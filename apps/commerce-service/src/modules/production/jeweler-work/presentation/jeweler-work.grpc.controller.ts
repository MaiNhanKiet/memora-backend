import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  JEWELER_WORK_SERVICE_NAME,
  type OwnWorkOrderListRequest,
  type PaginatedGrpcResult,
  type WorkOrderDetail,
  type WorkOrderNoteRequest,
  type WorkOrderRequest,
  type WorkOrderSummary,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { JewelerWorkUseCases } from '../application/jeweler-work.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class JewelerWorkGrpcController {
  constructor(private readonly work: JewelerWorkUseCases) {}

  @GrpcMethod(JEWELER_WORK_SERVICE_NAME, 'ListOwnWorkOrders')
  listOwnWorkOrders(
    request: OwnWorkOrderListRequest,
  ): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    return this.work.list(request);
  }

  @GrpcMethod(JEWELER_WORK_SERVICE_NAME, 'GetOwnWorkOrder')
  getOwnWorkOrder(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.work.get(request);
  }

  @GrpcMethod(JEWELER_WORK_SERVICE_NAME, 'StartWork')
  startWork(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.work.start(request);
  }

  @GrpcMethod(JEWELER_WORK_SERVICE_NAME, 'ReportWorkIssue')
  reportWorkIssue(request: WorkOrderNoteRequest): Promise<WorkOrderDetail> {
    return this.work.reportIssue(request);
  }

  @GrpcMethod(JEWELER_WORK_SERVICE_NAME, 'CompleteWork')
  completeWork(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.work.complete(request);
  }
}
