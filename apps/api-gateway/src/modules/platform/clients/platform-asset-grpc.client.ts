import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  EXPERIENCE_PACKAGE,
  PLATFORM_ASSET_SERVICE_NAME,
  type CreateAssetUploadRequest,
  type CreateAssetUploadResponse,
  type GetAssetUrlRequest,
  type GetAssetUrlResponse,
  type PlatformAssetServiceClient,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const EXPERIENCE_ASSET_GRPC_CLIENT = 'EXPERIENCE_ASSET_GRPC_CLIENT';

export function experienceAssetGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_ASSET_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/platform.proto',
    optional: true,
  });
}

@Injectable()
export class PlatformAssetGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PlatformAssetServiceClient;

  constructor(
    @Inject(EXPERIENCE_ASSET_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
      outageReasons: [ASSET_REASONS.STORAGE_UNAVAILABLE],
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService<PlatformAssetServiceClient>(
      PLATFORM_ASSET_SERVICE_NAME,
    );
  }

  createUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse> {
    return this.unary((metadata) =>
      this.service.createAssetUpload(request, metadata),
    );
  }

  getUrl(request: GetAssetUrlRequest): Promise<GetAssetUrlResponse> {
    return this.unary((metadata) =>
      this.service.getAssetUrl(request, metadata),
    );
  }
}
