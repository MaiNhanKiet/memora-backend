import { Module } from '@nestjs/common';
import { UNBOOKED_DELIVERIES } from './application/unbooked-delivery.repository';
import { UnbookedDeliveryUseCases } from './application/unbooked-delivery.use-cases';
import { PrismaUnbookedDeliveryRepository } from './infrastructure/prisma-unbooked-delivery.repository';
import { UnbookedClockScanWorker } from './infrastructure/unbooked-clock-scan.worker';
import { UnbookedDeliveryGrpcController } from './presentation/unbooked-delivery.grpc.controller';

/**
 * B11: Manager cases of home deliveries without a valid booking for 30 days and the daily clock
 * scan. The clock emails are fulfillment events sent by the pickup notification worker.
 */
@Module({
  controllers: [UnbookedDeliveryGrpcController],
  providers: [
    UnbookedDeliveryUseCases,
    UnbookedClockScanWorker,
    {
      provide: UNBOOKED_DELIVERIES,
      useClass: PrismaUnbookedDeliveryRepository,
    },
  ],
})
export class UnbookedDeliveriesModule {}
