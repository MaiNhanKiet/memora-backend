import { Module } from '@nestjs/common';
import { BalancesModule } from '../balances/balances.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { HandOverOrderUseCase } from './application/hand-over-order.use-case';
import { HandoverNotices } from './application/handover-notices';
import { HANDOVER_REPOSITORY } from './application/handover.repository';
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
    RefuseRingsUseCase,
    PickupRemindersUseCase,
    PickupReminderTimer,
    HandoverNotices,
    { provide: HANDOVER_REPOSITORY, useClass: PrismaHandoverRepository },
  ],
})
export class HandoverModule {}
