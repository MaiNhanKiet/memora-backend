import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'node:path';
import {
  COMMERCE_ORDERING_GRPC_CLIENT,
  CommerceOrderPersonalizationContextAdapter,
  orderPersonalizationContextProvider,
} from './infrastructure/commerce-order-personalization-context.adapter';
import {
  COMMERCE_CATALOG_GRPC_CLIENT,
  CommerceEngravingSpecAdapter,
  engravingSpecProvider,
} from './infrastructure/commerce-engraving-spec.adapter';
import {
  CommerceRingItemVersionAdapter,
  ringItemVersionProvider,
} from './infrastructure/commerce-ring-item-version.adapter';
import { ENGRAVING_SPEC_PORT } from './engraving-spec.port';
import { ORDER_PERSONALIZATION_CONTEXT_PORT } from './order-personalization-context.port';
import { RING_ITEM_VERSION_PORT } from './ring-item-version.port';

function commerceClient(name: symbol, proto: string) {
  return {
    name,
    imports: [ConfigModule],
    inject: [ConfigService],
    useFactory: (config: ConfigService) => ({
      transport: Transport.GRPC as const,
      options: {
        url: config.getOrThrow<string>('operations.commerceGrpcUrl'),
        package: 'memora.commerce.v1',
        protoPath: join(process.cwd(), 'proto', proto),
        loader: {
          includeDirs: [join(process.cwd(), 'proto')],
          longs: String,
          keepCase: false,
        },
      },
    }),
  };
}

/**
 * Binds the order-facts, Ring Item Version and engraving-spec ports to the Commerce gRPC
 * adapters (one ordering client, one catalog client).
 */
@Module({
  imports: [
    ClientsModule.registerAsync([
      commerceClient(
        COMMERCE_ORDERING_GRPC_CLIENT,
        'commerce/v1/ordering.proto',
      ),
      commerceClient(COMMERCE_CATALOG_GRPC_CLIENT, 'commerce/v1/catalog.proto'),
    ]),
  ],
  providers: [
    CommerceOrderPersonalizationContextAdapter,
    orderPersonalizationContextProvider,
    CommerceRingItemVersionAdapter,
    ringItemVersionProvider,
    CommerceEngravingSpecAdapter,
    engravingSpecProvider,
  ],
  exports: [
    ORDER_PERSONALIZATION_CONTEXT_PORT,
    RING_ITEM_VERSION_PORT,
    ENGRAVING_SPEC_PORT,
  ],
})
export class OrderContextModule {}
