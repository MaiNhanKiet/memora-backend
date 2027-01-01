import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  FULFILLMENT_PACKAGE,
  HANDOVER_CODE_SERVICE_NAME,
  SHIPPER_TRIP_REASONS,
  type HandoverCode,
  type HandoverCodeRequest,
  type HandoverCodeServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const HANDOVER_CODE_GRPC_CLIENT = 'HANDOVER_CODE_GRPC_CLIENT';

export function handoverCodeGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: HANDOVER_CODE_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/handover-code.proto',
    optional: true,
  });
}

/** The code a customer gives the shipper. */
@Injectable()
export class HandoverCodeGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private codes!: HandoverCodeServiceClient;

  constructor(
    @Inject(HANDOVER_CODE_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [SHIPPER_TRIP_REASONS.CODES_UNAVAILABLE],
    });
  }

  onModuleInit(): void {
    this.codes = this.grpcClient.getService(HANDOVER_CODE_SERVICE_NAME);
  }

  get(request: HandoverCodeRequest): Promise<HandoverCode> {
    return this.unary((metadata) =>
      this.codes.getHandoverCode(request, metadata),
    );
  }
}
