import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  ENGRAVING_REASONS,
  PERSONALIZATION_PACKAGE,
  RING_ENGRAVING_SERVICE_NAME,
  type RingEngravingConfirmRequest,
  type RingEngravingRetakeRequest,
  type RingEngravings,
  type RingEngravingServiceClient,
  type RingEngravingSourceRequest,
  type RingEngravingsRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const RING_ENGRAVING_GRPC_CLIENT = 'RING_ENGRAVING_GRPC_CLIENT';

/** Commerce fetches the print, has it drawn and stores the drawing. */
const USE_SOURCE_TIMEOUT_MS = 60_000;

export function ringEngravingGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: RING_ENGRAVING_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PERSONALIZATION_PACKAGE,
    protoFile: 'personalization/v1/ring-engraving.proto',
    optional: true,
  });
}

@Injectable()
export class RingEngravingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: RingEngravingServiceClient;

  constructor(
    @Inject(RING_ENGRAVING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      ],
      unprocessableReasons: [
        ENGRAVING_REASONS.PRINT_UNREADABLE,
        ENGRAVING_REASONS.PRINT_UNUSABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService(RING_ENGRAVING_SERVICE_NAME);
  }

  get(request: RingEngravingsRequest): Promise<RingEngravings> {
    return this.unary((metadata) =>
      this.service.getRingEngravings(request, metadata),
    );
  }

  useSource(request: RingEngravingSourceRequest): Promise<RingEngravings> {
    return this.unary(
      (metadata) => this.service.useRingEngravingSource(request, metadata),
      USE_SOURCE_TIMEOUT_MS,
    );
  }

  confirm(request: RingEngravingConfirmRequest): Promise<RingEngravings> {
    return this.unary((metadata) =>
      this.service.confirmRingEngravings(request, metadata),
    );
  }

  retake(request: RingEngravingRetakeRequest): Promise<RingEngravings> {
    return this.unary((metadata) =>
      this.service.retakeRingEngraving(request, metadata),
    );
  }
}
