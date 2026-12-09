import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';

export const EXPERIENCE_GRPC = Symbol('EXPERIENCE_GRPC');

@Module({
  providers: [
    {
      provide: EXPERIENCE_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: config.get<OutboundGrpcTarget>(
            'operations.experienceNotifications',
          ),
          packages: ['memora.experience.v1'],
          protoFiles: [
            'experience/v1/notification.proto',
            'experience/v1/memory.proto',
            'experience/v1/platform.proto',
          ],
        }),
    },
  ],
  exports: [EXPERIENCE_GRPC],
})
export class ExperienceGrpcModule {}
