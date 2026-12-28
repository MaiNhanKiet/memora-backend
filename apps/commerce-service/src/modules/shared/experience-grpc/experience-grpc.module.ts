import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';
import { EXPERIENCE_PACKAGE } from '@app/contracts';
import { AssetFiles } from './asset-files';
import { EXPERIENCE_GRPC } from './experience-grpc.token';

@Module({
  providers: [
    {
      provide: EXPERIENCE_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: config.get<OutboundGrpcTarget>(
            'commerce.experienceNotifications',
          ),
          packages: [EXPERIENCE_PACKAGE],
          protoFiles: ['experience/v1/platform.proto'],
        }),
    },
    AssetFiles,
  ],
  exports: [EXPERIENCE_GRPC, AssetFiles],
})
export class ExperienceGrpcModule {}
