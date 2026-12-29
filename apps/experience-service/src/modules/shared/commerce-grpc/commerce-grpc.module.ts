import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboundGrpcConnection, readOutboundGrpcTarget } from '@app/common';
import { ORDERING_PACKAGE } from '@app/contracts';

/**
 * The one gRPC connection from Experience to Commerce (catalog, rings of a memory). Optional:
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
          packages: ['memora.commerce.v1', ORDERING_PACKAGE],
          protoFiles: [
            'commerce/v1/catalog.proto',
            'ordering/v1/memory-ring.proto',
          ],
        }),
    },
  ],
  exports: [COMMERCE_GRPC],
})
export class CommerceGrpcModule {}
