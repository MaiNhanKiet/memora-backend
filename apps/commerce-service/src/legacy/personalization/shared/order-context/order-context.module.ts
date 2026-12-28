import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../../shared/commerce-grpc/commerce-grpc.module';
import {
  CommerceOrderPersonalizationContextAdapter,
  orderPersonalizationContextProvider,
} from './infrastructure/commerce-order-personalization-context.adapter';
import {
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
import { SourceRingLockGuard } from './source-ring-lock.guard';

/**
 * Binds the order-facts, Ring Item Version and engraving-spec ports to the Commerce gRPC
 * adapters, which share the Operations → Commerce connection (CommerceGrpcModule).
 */
@Module({
  imports: [CommerceGrpcModule],
  providers: [
    CommerceOrderPersonalizationContextAdapter,
    orderPersonalizationContextProvider,
    CommerceRingItemVersionAdapter,
    ringItemVersionProvider,
    CommerceEngravingSpecAdapter,
    engravingSpecProvider,
    SourceRingLockGuard,
  ],
  exports: [
    ORDER_PERSONALIZATION_CONTEXT_PORT,
    RING_ITEM_VERSION_PORT,
    ENGRAVING_SPEC_PORT,
    SourceRingLockGuard,
  ],
})
export class OrderContextModule {}
