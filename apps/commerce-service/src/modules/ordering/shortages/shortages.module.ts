import { Module } from '@nestjs/common';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { ChoiceNotices } from './application/choice-notices';
import { CustomerShortagesUseCases } from './application/customer-shortages.use-cases';
import { REMINDER_CLAIMS } from './application/reminder-claims.port';
import { RemindUndecidedUseCase } from './application/remind-undecided.use-case';
import {
  SHORTAGE_QUERIES,
  SHORTAGE_REPOSITORY,
} from './application/shortage.repository';
import { StaffShortagesUseCases } from './application/staff-shortages.use-cases';
import { PrismaShortageQueries } from './infrastructure/prisma-shortage.queries';
import { PrismaShortageRepository } from './infrastructure/prisma-shortage.repository';
import { RedisReminderClaims } from './infrastructure/redis-reminder-claims';
import { ShortageReminderTimer } from './infrastructure/shortage-reminder.timer';
import { ShortageGrpcController } from './presentation/shortage.grpc.controller';

/** Parts that are missing for a paid order: what the Manager says and what the customer chooses. */
@Module({
  imports: [OrderingSharedModule],
  controllers: [ShortageGrpcController],
  providers: [
    CustomerShortagesUseCases,
    StaffShortagesUseCases,
    RemindUndecidedUseCase,
    ChoiceNotices,
    ShortageReminderTimer,
    { provide: SHORTAGE_QUERIES, useClass: PrismaShortageQueries },
    { provide: SHORTAGE_REPOSITORY, useClass: PrismaShortageRepository },
    { provide: REMINDER_CLAIMS, useClass: RedisReminderClaims },
  ],
})
export class ShortagesModule {}
