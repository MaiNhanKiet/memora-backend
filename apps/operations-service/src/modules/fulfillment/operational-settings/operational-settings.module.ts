import { Module } from '@nestjs/common';
import { OPERATIONAL_SETTINGS_REPOSITORY } from './application/operational-settings.repository';
import { OperationalSettingsUseCases } from './application/operational-settings.use-cases';
import { PrismaOperationalSettingsRepository } from './infrastructure/prisma-operational-settings.repository';
import { OperationalSettingsGrpcController } from './presentation/operational-settings.grpc.controller';

/** B3, B8: ADMIN-managed operational settings (list and change with history). */
@Module({
  controllers: [OperationalSettingsGrpcController],
  providers: [
    OperationalSettingsUseCases,
    {
      provide: OPERATIONAL_SETTINGS_REPOSITORY,
      useClass: PrismaOperationalSettingsRepository,
    },
  ],
})
export class OperationalSettingsModule {}
