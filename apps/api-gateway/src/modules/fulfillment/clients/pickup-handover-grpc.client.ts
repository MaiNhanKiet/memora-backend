import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PICKUP_HANDOVER_SERVICE_NAME,
  type PickupHandoverServiceClient,
  type CreatePickupHandoverSessionRequest,
  type GetPickupHandoverSessionRequest,
  type VerifyPickupRecipientRequest,
  type CompletePickupHandoverRequest,
  type GetPickupHandoverStatusRequest,
  type SetPickupAppointmentRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const PICKUP_HANDOVER_GRPC_CLIENT = 'PICKUP_HANDOVER_GRPC_CLIENT';

@Injectable()
export class PickupHandoverGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PickupHandoverServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PICKUP_HANDOVER_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<PickupHandoverServiceClient>(
      PICKUP_HANDOVER_SERVICE_NAME,
    );
  }

  listFollowUps(orderIds: string[]) {
    return this.unary((metadata) =>
      this.service.listPickupFollowUps({ orderIds }, metadata),
    );
  }

  setOwnPickupAppointment(request: SetPickupAppointmentRequest) {
    return this.unary((metadata) =>
      this.service.setOwnPickupAppointment(request, metadata),
    );
  }

  setManagedPickupAppointment(request: SetPickupAppointmentRequest) {
    return this.unary((metadata) =>
      this.service.setManagedPickupAppointment(request, metadata),
    );
  }

  createPickupHandoverSession(request: CreatePickupHandoverSessionRequest) {
    return this.unary((metadata) =>
      this.service.createPickupHandoverSession(request, metadata),
    );
  }

  getPickupHandoverSession(request: GetPickupHandoverSessionRequest) {
    return this.unary((metadata) =>
      this.service.getPickupHandoverSession(request, metadata),
    );
  }

  verifyPickupRecipient(request: VerifyPickupRecipientRequest) {
    return this.unary((metadata) =>
      this.service.verifyPickupRecipient(request, metadata),
    );
  }

  completePickupHandover(request: CompletePickupHandoverRequest) {
    return this.unary((metadata) =>
      this.service.completePickupHandover(request, metadata),
    );
  }

  getPickupHandoverStatus(request: GetPickupHandoverStatusRequest) {
    return this.unary((metadata) =>
      this.service.getPickupHandoverStatus(request, metadata),
    );
  }
}
