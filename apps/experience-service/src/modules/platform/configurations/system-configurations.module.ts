import { Module } from '@nestjs/common';
import { SYSTEM_CONFIGURATION_REPOSITORY } from './application/system-configuration.repository';
import { SystemConfigurationUseCases } from './application/system-configuration.use-cases';
import { PrismaSystemConfigurationRepository } from './infrastructure/prisma-system-configuration.repository';
import { SystemConfigurationGrpcController } from './presentation/system-configuration.grpc.controller';

/** Plan A2-A4: central system configurations (platform.system_configurations). */
@Module({
  controllers: [SystemConfigurationGrpcController],
  providers: [
    SystemConfigurationUseCases,
    {
      provide: SYSTEM_CONFIGURATION_REPOSITORY,
      useClass: PrismaSystemConfigurationRepository,
    },
  ],
})
export class SystemConfigurationsModule {}
