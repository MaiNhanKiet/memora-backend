import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../commerce-grpc/commerce-grpc.module';
import { CommerceOrderMilestonesClient } from './infrastructure/commerce-order-milestones.adapter';
import { ORDER_MILESTONES } from './order-milestones.port';

/** Order milestones port shared by production, fulfillment and after-sales. */
@Module({
  imports: [CommerceGrpcModule],
  providers: [
    { provide: ORDER_MILESTONES, useClass: CommerceOrderMilestonesClient },
  ],
  exports: [ORDER_MILESTONES],
})
export class OrderMilestonesModule {}
