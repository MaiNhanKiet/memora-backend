import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, readOutboundGrpcTarget } from '@app/common';

/**
 * The one gRPC connection from Experience to Commerce (catalog, ordering). Optional:
 * unset COMMERCE_GRPC_URL / COMMERCE_INTERNAL_GRPC_SECRET means callers degrade or answer 503.
 */
export const COMMERCE_GRPC = Symbol('COMMERCE_GRPC');

@Module({
  providers: [
    {
      provide: COMMERCE_GRPC,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new OutboundGrpcConnection({
          target: readOutboundGrpcTarget(
            config,
            'experience.commerceGrpcUrl',
            'experience.commerceInternalGrpcSecret',
          ),
          packages: ['memora.commerce.v1'],
          protoFiles: [
            'commerce/v1/catalog.proto',
            'commerce/v1/ordering.proto',
            'commerce/v1/data-rights.proto',
          ],
        }),
    },
  ],
  exports: [COMMERCE_GRPC],
})
export class CommerceGrpcModule {}
