import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, type OutboundGrpcTarget } from '@app/common';

/**
 * After-sales, production, fulfillment and personalization -> the ordering, catalog, inventory and
 * pricing domains. They now run in this same process, so the connection targets this service
 * (COMMERCE_GRPC_URL). A call goes away when its domain is rewritten to call the other one directly.
 */
export const COMMERCE_GRPC = Symbol('COMMERCE_GRPC');

@Module({
  providers: [
    {
      provide: COMMERCE_GRPC,
      inject: [ConfigService],
      // Required in every environment: env validation already rejects a missing value.
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: config.getOrThrow<OutboundGrpcTarget>('commerce.selfGrpc'),
          waitForReady: true,
          packages: ['memora.commerce.v1'],
          protoFiles: [
            'commerce/v1/ordering.proto',
            'commerce/v1/catalog.proto',
            'commerce/v1/inventory.proto',
            'commerce/v1/pricing.proto',
          ],
        }),
    },
  ],
  exports: [COMMERCE_GRPC],
})
export class CommerceGrpcModule {}
