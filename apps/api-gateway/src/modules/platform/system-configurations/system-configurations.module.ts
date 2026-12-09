import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  PlatformConfigurationGrpcClient,
  experiencePlatformConfigurationGrpcClientOptions,
} from '../clients/platform-configuration-grpc.client';
import { SystemConfigurationsController } from './controllers/system-configurations.controller';

/** Plan A3: /admin/system-configurations (Experience platform.system_configurations). */
@Module({
  imports: [
    ClientsModule.registerAsync([
      experiencePlatformConfigurationGrpcClientOptions(),
    ]),
  ],
  controllers: [SystemConfigurationsController],
  providers: [PlatformConfigurationGrpcClient],
})
export class SystemConfigurationsModule {}
