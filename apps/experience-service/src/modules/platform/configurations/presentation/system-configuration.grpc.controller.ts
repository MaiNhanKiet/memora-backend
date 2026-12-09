import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PLATFORM_CONFIGURATION_SERVICE_NAME,
  type GetSystemConfigurationsRequest,
  type GetSystemConfigurationsResponse,
  type ListSystemConfigurationHistoryRequest,
  type ListSystemConfigurationHistoryResponse,
  type ListSystemConfigurationsRequest,
  type ListSystemConfigurationsResponse,
  type PlatformConfigurationServiceGrpcController,
  type SystemConfiguration,
  type UpdateSystemConfigurationRequest,
} from '@app/contracts';
import { ExperienceInternalGrpcAuthGuard } from '../../../../grpc/experience-internal-grpc-auth.guard';
import { SystemConfigurationUseCases } from '../application/system-configuration.use-cases';

/** Thin gRPC adapter. Actor parsing and validation live in the use cases. */
@Controller()
@UseGuards(ExperienceInternalGrpcAuthGuard)
export class SystemConfigurationGrpcController implements PlatformConfigurationServiceGrpcController {
  constructor(private readonly configurations: SystemConfigurationUseCases) {}

  @GrpcMethod(PLATFORM_CONFIGURATION_SERVICE_NAME, 'ListSystemConfigurations')
  listSystemConfigurations(
    request: ListSystemConfigurationsRequest,
  ): Promise<ListSystemConfigurationsResponse> {
    return this.configurations.list(request);
  }

  @GrpcMethod(PLATFORM_CONFIGURATION_SERVICE_NAME, 'UpdateSystemConfiguration')
  updateSystemConfiguration(
    request: UpdateSystemConfigurationRequest,
  ): Promise<SystemConfiguration> {
    return this.configurations.update(request);
  }

  @GrpcMethod(
    PLATFORM_CONFIGURATION_SERVICE_NAME,
    'ListSystemConfigurationHistory',
  )
  listSystemConfigurationHistory(
    request: ListSystemConfigurationHistoryRequest,
  ): Promise<ListSystemConfigurationHistoryResponse> {
    return this.configurations.history(request);
  }

  @GrpcMethod(PLATFORM_CONFIGURATION_SERVICE_NAME, 'GetSystemConfigurations')
  getSystemConfigurations(
    request: GetSystemConfigurationsRequest,
  ): Promise<GetSystemConfigurationsResponse> {
    return this.configurations.get(request);
  }
}
