import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  EXPERIENCE_PACKAGE,
  PLATFORM_CONFIGURATION_SERVICE_NAME,
  type ListSystemConfigurationHistoryRequest,
  type ListSystemConfigurationHistoryResponse,
  type ListSystemConfigurationsRequest,
  type ListSystemConfigurationsResponse,
  type PlatformConfigurationServiceClient,
  type SystemConfiguration,
  type UpdateSystemConfigurationRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

export const EXPERIENCE_PLATFORM_CONFIGURATION_GRPC_CLIENT =
  'EXPERIENCE_PLATFORM_CONFIGURATION_GRPC_CLIENT';

export function experiencePlatformConfigurationGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_PLATFORM_CONFIGURATION_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/platform.proto',
    optional: true,
  });
}

@Injectable()
export class PlatformConfigurationGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PlatformConfigurationServiceClient;

  constructor(
    @Inject(EXPERIENCE_PLATFORM_CONFIGURATION_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<PlatformConfigurationServiceClient>(
        PLATFORM_CONFIGURATION_SERVICE_NAME,
      );
  }

  list(
    request: ListSystemConfigurationsRequest,
  ): Promise<ListSystemConfigurationsResponse> {
    return this.unary((metadata) =>
      this.service.listSystemConfigurations(request, metadata),
    );
  }

  update(
    request: UpdateSystemConfigurationRequest,
  ): Promise<SystemConfiguration> {
    return this.unary((metadata) =>
      this.service.updateSystemConfiguration(request, metadata),
    );
  }

  history(
    request: ListSystemConfigurationHistoryRequest,
  ): Promise<ListSystemConfigurationHistoryResponse> {
    return this.unary((metadata) =>
      this.service.listSystemConfigurationHistory(request, metadata),
    );
  }
}
