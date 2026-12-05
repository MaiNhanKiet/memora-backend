import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';
import {
  AFTER_SALES_PACKAGE,
  FULFILLMENT_PACKAGE,
  PERSONALIZATION_PACKAGE,
  PRODUCTION_PACKAGE,
} from '@app/contracts';

/**
 * The shared gRPC connection from Commerce to Operations.
 * Optional: unset OPERATIONS_GRPC_URL / OPERATIONS_INTERNAL_GRPC_SECRET means callers answer 503.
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
            'commerce.operationsClaimAccess',
          ),
          packages: [
            AFTER_SALES_PACKAGE,
            PRODUCTION_PACKAGE,
            FULFILLMENT_PACKAGE,
            PERSONALIZATION_PACKAGE,
          ],
          protoFiles: [
            'operations/v1/after-sales.proto',
            'operations/v1/production.proto',
            'operations/v1/fulfillment.proto',
            'personalization/v1/personalization.proto',
          ],
        }),
    },
  ],
  exports: [OPERATIONS_GRPC],
})
export class OperationsGrpcModule {}
