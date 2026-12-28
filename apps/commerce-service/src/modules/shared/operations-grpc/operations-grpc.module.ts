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
 * Commerce domains -> after-sales, production, fulfillment and personalization. Those domains now
 * run in this same process, so the connection targets this service (COMMERCE_GRPC_URL). A call goes
 * away when its domain is rewritten to call the other one directly.
 */
export const OPERATIONS_GRPC = Symbol('OPERATIONS_GRPC');

@Module({
  providers: [
    {
      provide: OPERATIONS_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: config.getOrThrow<OutboundGrpcTarget>('commerce.selfGrpc'),
          waitForReady: true,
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
