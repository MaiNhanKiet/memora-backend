import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  JEWELER_WORK_SERVICE_NAME,
  PRODUCTION_PACKAGE,
  WORK_ORDER_REASONS,
  WORK_ORDER_STAFF_SERVICE_NAME,
  type JewelerListRequest,
  type JewelerListResponse,
  type JewelerWorkServiceClient,
  type OwnWorkOrderListRequest,
  type PaginatedGrpcResult,
  type ProductionCounts,
  type ProductionCountsRequest,
  type QcCheckRequest,
  type RingToMake,
  type RingToMakeListRequest,
  type WorkOrderAssignRequest,
  type WorkOrderChangeRequest,
  type WorkOrderDetail,
  type WorkOrderListRequest,
  type WorkOrderNoteRequest,
  type WorkOrderRequest,
  type WorkOrderStaffServiceClient,
  type WorkOrderSummary,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const WORK_ORDERS_GRPC_CLIENT = 'WORK_ORDERS_GRPC_CLIENT';

export function workOrdersGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: WORK_ORDERS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PRODUCTION_PACKAGE,
    protoFile: 'production/v1/production.proto',
    optional: true,
  });
}

/** Giving out and checking work, and the own work of a Jeweler. */
@Injectable()
export class WorkOrdersGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private staff!: WorkOrderStaffServiceClient;
  private jeweler!: JewelerWorkServiceClient;

  constructor(
    @Inject(WORK_ORDERS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [WORK_ORDER_REASONS.STAFF_UNAVAILABLE],
    });
  }

  onModuleInit(): void {
    this.staff = this.grpcClient.getService(WORK_ORDER_STAFF_SERVICE_NAME);
    this.jeweler = this.grpcClient.getService(JEWELER_WORK_SERVICE_NAME);
  }

  listRingsToMake(
    request: RingToMakeListRequest,
  ): Promise<PaginatedGrpcResult<RingToMake>> {
    return this.unary((metadata) =>
      this.staff.listRingsToMake(request, metadata),
    );
  }

  listJewelers(request: JewelerListRequest): Promise<JewelerListResponse> {
    return this.unary((metadata) => this.staff.listJewelers(request, metadata));
  }

  assignWorkOrder(request: WorkOrderAssignRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.staff.assignWorkOrder(request, metadata),
    );
  }

  listWorkOrders(
    request: WorkOrderListRequest,
  ): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    return this.unary((metadata) =>
      this.staff.listWorkOrders(request, metadata),
    );
  }

  getWorkOrder(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) => this.staff.getWorkOrder(request, metadata));
  }

  changeWorkOrder(request: WorkOrderChangeRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.staff.changeWorkOrder(request, metadata),
    );
  }

  resolveWorkOrderIssue(
    request: WorkOrderNoteRequest,
  ): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.staff.resolveWorkOrderIssue(request, metadata),
    );
  }

  recordQcCheck(request: QcCheckRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.staff.recordQcCheck(request, metadata),
    );
  }

  getProductionCounts(
    request: ProductionCountsRequest,
  ): Promise<ProductionCounts> {
    return this.unary((metadata) =>
      this.staff.getProductionCounts(request, metadata),
    );
  }

  listOwnWorkOrders(
    request: OwnWorkOrderListRequest,
  ): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    return this.unary((metadata) =>
      this.jeweler.listOwnWorkOrders(request, metadata),
    );
  }

  getOwnWorkOrder(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.jeweler.getOwnWorkOrder(request, metadata),
    );
  }

  startWork(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) => this.jeweler.startWork(request, metadata));
  }

  reportWorkIssue(request: WorkOrderNoteRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.jeweler.reportWorkIssue(request, metadata),
    );
  }

  completeWork(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.unary((metadata) =>
      this.jeweler.completeWork(request, metadata),
    );
  }
}
