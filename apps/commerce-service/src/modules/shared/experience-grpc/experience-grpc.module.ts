import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';

/**
 * The shared gRPC connection from Commerce to Experience (platform notifications).
 * Optional: unset EXPERIENCE_GRPC_URL / EXPERIENCE_INTERNAL_GRPC_SECRET means notifications are skipped.
 */
export const EXPERIENCE_GRPC = Symbol('EXPERIENCE_GRPC');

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
          packages: ['memora.experience.v1'],
          protoFiles: ['experience/v1/notification.proto'],
        }),
    },
  ],
  exports: [EXPERIENCE_GRPC],
})
export class ExperienceGrpcModule {}
