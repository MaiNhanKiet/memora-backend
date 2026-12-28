import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  BLANK_REASONS,
  BLANK_SERVICE_NAME,
  DESIGN_PACKAGE,
  SETTING_REASONS,
  type BlankGeneration,
  type BlankGenerationRequest,
  type BlankServiceClient,
  type BlankVersionRequest,
  type Design,
  type DesignRequest,
  type ShapeMessageRequest,
  type ShapeTalk,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const BLANK_GRPC_CLIENT = 'BLANK_GRPC_CLIENT';
/** Commerce may ask the AI three times, 12 s each, when two messages come at once. */
const TALK_TIMEOUT_MS = 40_000;
/** Checks a reference picture in the storage and adds a job. */
const START_TIMEOUT_MS = 20_000;

export function blankGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: BLANK_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: DESIGN_PACKAGE,
    protoFile: 'design/v1/blank.proto',
    optional: true,
  });
}

@Injectable()
export class BlankGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private service!: BlankServiceClient;

  constructor(
    @Inject(BLANK_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        SETTING_REASONS.UNAVAILABLE,
        BLANK_REASONS.UNAVAILABLE,
        BLANK_REASONS.TRY_AGAIN,
      ],
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<BlankServiceClient>(BLANK_SERVICE_NAME);
  }

  getShapeTalk(request: DesignRequest): Promise<ShapeTalk> {
    return this.unary((metadata) =>
      this.service.getShapeTalk(request, metadata),
    );
  }

  sendShapeMessage(request: ShapeMessageRequest): Promise<ShapeTalk> {
    return this.unary(
      (metadata) => this.service.sendShapeMessage(request, metadata),
      TALK_TIMEOUT_MS,
    );
  }

  startBlankGeneration(
    request: BlankGenerationRequest,
  ): Promise<BlankGeneration> {
    return this.unary(
      (metadata) => this.service.startBlankGeneration(request, metadata),
      START_TIMEOUT_MS,
    );
  }

  getBlankGeneration(request: DesignRequest): Promise<BlankGeneration> {
    return this.unary((metadata) =>
      this.service.getBlankGeneration(request, metadata),
    );
  }

  selectBlankVersion(request: BlankVersionRequest): Promise<Design> {
    return this.unary((metadata) =>
      this.service.selectBlankVersion(request, metadata),
    );
  }
}
