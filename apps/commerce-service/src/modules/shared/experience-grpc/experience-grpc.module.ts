import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';
import { EXPERIENCE_PACKAGE } from '@app/contracts';

/**
 * The gRPC connection from Commerce to Experience. Optional: without EXPERIENCE_GRPC_URL and
 * EXPERIENCE_INTERNAL_GRPC_SECRET each caller uses its own fallback.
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
          packages: [EXPERIENCE_PACKAGE],
          protoFiles: ['experience/v1/platform.proto'],
        }),
    },
  ],
  exports: [EXPERIENCE_GRPC],
})
export class ExperienceGrpcModule {}
