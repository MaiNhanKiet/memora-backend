import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DELIVERY_SERVICE_NAME,
  type AssignDeliveryRequest,
  type CreateDeliveryRequest,
  type DeliveryServiceClient,
  type ListAssignedDeliveriesRequest,
  type ListDeliveriesRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../../common/grpc/domain-grpc';
import { PICKUP_HANDOVER_GRPC_CLIENT } from '../../handover/clients/pickup-handover-grpc.client';

@Injectable()
export class DeliveryGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: DeliveryServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PICKUP_HANDOVER_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<DeliveryServiceClient>(
      DELIVERY_SERVICE_NAME,
    );
  }

  create(request: CreateDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.createDelivery(request, metadata),
    );
  }

  list(request: ListDeliveriesRequest) {
    return this.unary((metadata) =>
      this.service.listDeliveries(request, metadata),
    );
  }

  assign(request: AssignDeliveryRequest) {
    return this.unary((metadata) =>
      this.service.assignDelivery(request, metadata),
    );
  }

  listAssigned(request: ListAssignedDeliveriesRequest) {
    return this.unary((metadata) =>
      this.service.listAssignedDeliveries(request, metadata),
    );
  }
}
