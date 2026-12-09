import { Module } from '@nestjs/common';
import { SYSTEM_CONFIGURATION_REPOSITORY } from './application/system-configuration.repository';
import { SystemConfigurationValueReader } from './application/system-configuration-value.reader';
import { SystemConfigurationUseCases } from './application/system-configuration.use-cases';
import { PrismaSystemConfigurationRepository } from './infrastructure/prisma-system-configuration.repository';
import { SystemConfigurationGrpcController } from './presentation/system-configuration.grpc.controller';

/** Plan A2-A4: central system configurations (platform.system_configurations). */
@Module({
  controllers: [SystemConfigurationGrpcController],
  providers: [
    SystemConfigurationUseCases,
    SystemConfigurationValueReader,
    {
      provide: SYSTEM_CONFIGURATION_REPOSITORY,
      useClass: PrismaSystemConfigurationRepository,
    },
  ],
  exports: [SystemConfigurationValueReader],
})
export class SystemConfigurationsModule {}
