import { Module } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import { RedisService } from '../../../persistence/redis/redis.service';
import { RedisPickupCodes } from '../../shared/pickup-codes/redis-pickup-codes';
import { BalancesModule } from '../balances/balances.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { HandOverOrderUseCase } from './application/hand-over-order.use-case';
import { HandoverNotices } from './application/handover-notices';
import { HANDOVER_REPOSITORY } from './application/handover.repository';
import {
  ORDER_PICKUP_CODES,
  OrderPickupCodeUseCases,
} from './application/order-pickup-code.use-cases';
import { PickupRemindersUseCase } from './application/pickup-reminders.use-case';
import { RefuseRingsUseCase } from './application/refuse-rings.use-case';
import { PickupReminderTimer } from './infrastructure/pickup-reminder.timer';
import { PrismaHandoverRepository } from './infrastructure/prisma-handover.repository';
import { HandoverGrpcController } from './presentation/handover.grpc.controller';

/** Rings that are ready: handed over or refused in the store, and reminders until somebody fetches them. */
@Module({
  imports: [OrderingSharedModule, BalancesModule],
  controllers: [HandoverGrpcController],
  providers: [
    HandOverOrderUseCase,
    OrderPickupCodeUseCases,
    RefuseRingsUseCase,
    PickupRemindersUseCase,
    PickupReminderTimer,
    HandoverNotices,
    { provide: HANDOVER_REPOSITORY, useClass: PrismaHandoverRepository },
    {
      provide: ORDER_PICKUP_CODES,
      inject: [RedisService],
      useFactory: (redis: RedisService) =>
        new RedisPickupCodes(redis, {
          name: 'order',
          unavailable: ORDER_REASONS.PICKUP_CODE_UNAVAILABLE,
        }),
    },
  ],
})
export class HandoverModule {}
