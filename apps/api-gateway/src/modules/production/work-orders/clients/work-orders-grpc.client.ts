import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  WORK_ORDERS_SERVICE_NAME,
  type WorkOrdersServiceClient,
  type CreateWorkOrderRequest,
  type AssignWorkOrderRequest,
  type ListAssignedWorkOrdersRequest,
  type ListManagedWorkOrdersRequest,
  type ReportProductionExceptionRequest,
  type WorkOrderActorRequest,
  type CompleteWorkOrderStepRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../../common/grpc/domain-grpc';
import { PRODUCTION_GRPC_CLIENT } from '../../final-qc/clients/final-qc-grpc.client';

@Injectable()
export class WorkOrdersGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: WorkOrdersServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PRODUCTION_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit() {
    this.service = this.client.getService<WorkOrdersServiceClient>(
      WORK_ORDERS_SERVICE_NAME,
    );
  }

  createWorkOrder(request: CreateWorkOrderRequest) {
    return this.unary((metadata) =>
      this.service.createWorkOrder(request, metadata),
    );
  }

  assignWorkOrder(request: AssignWorkOrderRequest) {
    return this.unary((metadata) =>
      this.service.assignWorkOrder(request, metadata),
    );
  }

  listAssignedWorkOrders(request: ListAssignedWorkOrdersRequest) {
    return this.unary((metadata) =>
      this.service.listAssignedWorkOrders(request, metadata),
    );
  }

  getAssignedWorkOrder(request: WorkOrderActorRequest) {
    return this.unary((metadata) =>
      this.service.getAssignedWorkOrder(request, metadata),
    );
  }

  startWorkOrder(request: WorkOrderActorRequest) {
    return this.unary((metadata) =>
      this.service.startWorkOrder(request, metadata),
    );
  }

  completeWorkOrderStep(request: CompleteWorkOrderStepRequest) {
    return this.unary((metadata) =>
      this.service.completeWorkOrderStep(request, metadata),
    );
  }

  completeWorkOrder(request: WorkOrderActorRequest) {
    return this.unary((metadata) =>
      this.service.completeWorkOrder(request, metadata),
    );
  }

  listManagedWorkOrders(request: ListManagedWorkOrdersRequest) {
    return this.unary((metadata) =>
      this.service.listManagedWorkOrders(request, metadata),
    );
  }

  getManagedWorkOrder(request: WorkOrderActorRequest) {
    return this.unary((metadata) =>
      this.service.getManagedWorkOrder(request, metadata),
    );
  }

  reportProductionException(request: ReportProductionExceptionRequest) {
    return this.unary((metadata) =>
      this.service.reportProductionException(request, metadata),
    );
  }
}
