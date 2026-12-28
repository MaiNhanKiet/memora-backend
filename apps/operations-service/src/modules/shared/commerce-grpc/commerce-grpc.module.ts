import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection } from '@app/common';

/** The one gRPC connection from Operations to Commerce (ordering, catalog, inventory). */
export const COMMERCE_GRPC = Symbol('COMMERCE_GRPC');

@Module({
  providers: [
    {
      provide: COMMERCE_GRPC,
      inject: [ConfigService],
      // Required in every environment: env validation already rejects a missing value.
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: {
            url: config.getOrThrow<string>('operations.commerceGrpcUrl'),
            secret: config.getOrThrow<string>(
              'operations.commerceInternalGrpcSecret',
            ),
          },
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
