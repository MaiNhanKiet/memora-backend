import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../experience-grpc/experience-grpc.module';
import { SystemConfigurationReader } from './system-configuration.reader';

/** One shared, cached reader of the Experience settings. */
@Module({
  imports: [ExperienceGrpcModule],
  providers: [SystemConfigurationReader],
  exports: [SystemConfigurationReader],
})
export class SystemConfigurationsModule {}
