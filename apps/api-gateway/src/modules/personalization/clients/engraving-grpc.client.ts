import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  ENGRAVING_REASONS,
  ENGRAVING_SERVICE_NAME,
  PERSONALIZATION_PACKAGE,
  type CurrentPolicies,
  type EngravingServiceClient,
  type EngravingSource,
  type EngravingSourceCreateRequest,
  type EngravingSourceDeleteRequest,
  type EngravingSourceListRequest,
  type EngravingSourceListResponse,
  type EngravingSourceRenameRequest,
  type ListSoundwaveStylesResponse,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const ENGRAVING_GRPC_CLIENT = 'ENGRAVING_GRPC_CLIENT';

/** The storage also has to delete the files. */
const DELETE_TIMEOUT_MS = 20_000;

export function engravingGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: ENGRAVING_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: PERSONALIZATION_PACKAGE,
    protoFile: 'personalization/v1/engraving.proto',
    optional: true,
  });
}

@Injectable()
export class EngravingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: EngravingServiceClient;

  constructor(
    @Inject(ENGRAVING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService<EngravingServiceClient>(
      ENGRAVING_SERVICE_NAME,
    );
  }

  listSources(
    request: EngravingSourceListRequest,
  ): Promise<EngravingSourceListResponse> {
    return this.unary((metadata) =>
      this.service.listEngravingSources(request, metadata),
    );
  }

  createSource(
    request: EngravingSourceCreateRequest,
  ): Promise<EngravingSource> {
    return this.unary((metadata) =>
      this.service.createEngravingSource(request, metadata),
    );
  }

  renameSource(
    request: EngravingSourceRenameRequest,
  ): Promise<EngravingSource> {
    return this.unary((metadata) =>
      this.service.renameEngravingSource(request, metadata),
    );
  }

  async deleteSource(request: EngravingSourceDeleteRequest): Promise<void> {
    await this.unary(
      (metadata) => this.service.deleteEngravingSource(request, metadata),
      DELETE_TIMEOUT_MS,
    );
  }

  getCurrentPolicies(): Promise<CurrentPolicies> {
    return this.unary((metadata) =>
      this.service.getEngravingPolicies({}, metadata),
    );
  }

  listWaveStyles(): Promise<ListSoundwaveStylesResponse> {
    return this.unary((metadata) => this.service.listWaveStyles({}, metadata));
  }
}
