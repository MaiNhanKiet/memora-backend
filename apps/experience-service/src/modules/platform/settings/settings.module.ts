import { Module } from '@nestjs/common';
import { SETTINGS_REPOSITORY } from './application/settings.repository';
import { SettingsUseCases } from './application/settings.use-cases';
import { PrismaSettingsRepository } from './infrastructure/prisma-settings.repository';
import { SettingsGrpcController } from './presentation/settings.grpc.controller';

/** `platform.settings`: the 22 keys of `settings.registry.ts` in `@app/contracts`. */
@Module({
  controllers: [SettingsGrpcController],
  providers: [
    SettingsUseCases,
    { provide: SETTINGS_REPOSITORY, useClass: PrismaSettingsRepository },
  ],
  exports: [SettingsUseCases],
})
export class SettingsModule {}
