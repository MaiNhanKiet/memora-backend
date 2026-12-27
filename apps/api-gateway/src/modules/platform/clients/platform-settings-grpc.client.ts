import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  EXPERIENCE_PACKAGE,
  PLATFORM_SETTINGS_SERVICE_NAME,
  type GetSettingsRequest,
  type GetSettingsResponse,
  type PlatformSettingsServiceClient,
  type Setting,
  type UpdateSettingRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const EXPERIENCE_SETTINGS_GRPC_CLIENT = 'EXPERIENCE_SETTINGS_GRPC_CLIENT';

export function experienceSettingsGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_SETTINGS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/platform.proto',
    optional: true,
  });
}

@Injectable()
export class PlatformSettingsGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PlatformSettingsServiceClient;

  constructor(
    @Inject(EXPERIENCE_SETTINGS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.grpcClient.getService<PlatformSettingsServiceClient>(
      PLATFORM_SETTINGS_SERVICE_NAME,
    );
  }

  get(request: GetSettingsRequest): Promise<GetSettingsResponse> {
    return this.unary((metadata) =>
      this.service.getSettings(request, metadata),
    );
  }

  update(request: UpdateSettingRequest): Promise<Setting> {
    return this.unary((metadata) =>
      this.service.updateSetting(request, metadata),
    );
  }
}
