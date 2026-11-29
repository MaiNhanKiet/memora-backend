import { Module } from '@nestjs/common';
import { OrderingGrpcController } from './presentation/ordering.grpc.controller';
import { OrderingService } from './application/ordering.service';
import { OrderingRepository } from './infrastructure/ordering.repository';
import { PayosProvider } from './infrastructure/payment/payos.provider';
import { RingItemVersionLifecycleService } from './application/ring-item-version-lifecycle.service';
import { RingItemVersionRepository } from './infrastructure/ring-item-version.repository';

@Module({
  controllers: [OrderingGrpcController],
  providers: [
    OrderingService,
    OrderingRepository,
    PayosProvider,
    RingItemVersionLifecycleService,
    RingItemVersionRepository,
  ],
  exports: [OrderingService, OrderingRepository, PayosProvider],
})
export class OrderingCoreModule {}
