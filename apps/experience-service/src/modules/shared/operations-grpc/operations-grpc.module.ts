import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, readOutboundGrpcTarget } from '@app/common';
import { FULFILLMENT_PACKAGE, PERSONALIZATION_PACKAGE } from '@app/contracts';

/**
 * The one gRPC connection from Experience to the operations protos (fulfillment, personalization),
 * which commerce-service hosts. Optional: unset COMMERCE_GRPC_URL / COMMERCE_INTERNAL_GRPC_SECRET
 * means callers answer 503.
 */
export const OPERATIONS_GRPC = Symbol('OPERATIONS_GRPC');

@Module({
  providers: [
    {
      provide: OPERATIONS_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: readOutboundGrpcTarget(
            config,
            'experience.commerceGrpcUrl',
            'experience.commerceInternalGrpcSecret',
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
