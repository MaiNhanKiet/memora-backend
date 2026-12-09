import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../experience-grpc/experience-grpc.module';
import { SystemConfigurationReader } from './system-configuration.reader';

/** Plan A4: one shared, cached reader of the central system configurations (Experience). */
@Module({
  imports: [ExperienceGrpcModule],
  providers: [SystemConfigurationReader],
  exports: [SystemConfigurationReader],
})
export class SystemConfigurationsModule {}
