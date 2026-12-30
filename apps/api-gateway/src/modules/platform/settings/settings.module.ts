import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  experienceSettingsGrpcClientOptions,
  PlatformSettingsGrpcClient,
} from '../clients/platform-settings-grpc.client';
import { StoreInfoController } from '../store-info/controllers/store-info.controller';
import { SettingsController } from './controllers/settings.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([experienceSettingsGrpcClientOptions()]),
  ],
  controllers: [SettingsController, StoreInfoController],
  providers: [PlatformSettingsGrpcClient],
})
export class SettingsModule {}
