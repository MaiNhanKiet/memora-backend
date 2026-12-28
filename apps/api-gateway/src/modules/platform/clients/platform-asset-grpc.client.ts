import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { ERROR_CODES, isRecord } from '@app/common';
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
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService<PlatformAssetServiceClient>(
      PLATFORM_ASSET_SERVICE_NAME,
    );
  }

  /** The shared mapper drops the message of every 5xx; "storage is off" differs from "service is down". */
  protected override mapError(error: unknown): HttpException {
    if (
      isRecord(error) &&
      error.details === ASSET_REASONS.STORAGE_UNAVAILABLE
    ) {
      return new HttpException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: ASSET_REASONS.STORAGE_UNAVAILABLE,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return super.mapError(error);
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
