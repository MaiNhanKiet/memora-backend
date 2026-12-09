import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';
import { FULFILLMENT_PACKAGE, PERSONALIZATION_PACKAGE } from '@app/contracts';

/**
 * The one gRPC connection from Experience to Operations (fulfillment). Optional: unset
 * OPERATIONS_GRPC_URL / OPERATIONS_INTERNAL_GRPC_SECRET means callers answer 503.
 */
export const OPERATIONS_GRPC = Symbol('OPERATIONS_GRPC');

@Module({
  providers: [
    {
      provide: OPERATIONS_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: config.get<OutboundGrpcTarget>(
            'experience.memoryActivation.fulfillment',
          ),
          packages: [FULFILLMENT_PACKAGE, PERSONALIZATION_PACKAGE],
          protoFiles: [
            'operations/v1/fulfillment.proto',
            'personalization/v1/personalization.proto',
          ],
        }),
    },
  ],
  exports: [OPERATIONS_GRPC],
})
export class OperationsGrpcModule {}
