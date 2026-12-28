import { Module } from '@nestjs/common';
import { PersonalizationSharedModule } from '../shared/personalization-shared.module';
import { EngravingRemindersUseCase } from './application/engraving-reminders.use-case';
import { RingEngravingUseCases } from './application/ring-engraving.use-cases';
import { RING_ENGRAVINGS } from './application/ring-engravings.port';
import { EngravingReminderTimer } from './infrastructure/engraving-reminder.timer';
import { PrismaRingEngravings } from './infrastructure/prisma-ring-engravings';
import { RingEngravingGrpcController } from './presentation/ring-engraving.grpc.controller';

/** The engravings of ordered rings, until the customer has confirmed them. */
@Module({
  imports: [PersonalizationSharedModule],
  controllers: [RingEngravingGrpcController],
  providers: [
    RingEngravingUseCases,
    EngravingRemindersUseCase,
    EngravingReminderTimer,
    { provide: RING_ENGRAVINGS, useClass: PrismaRingEngravings },
  ],
})
export class RingEngravingsModule {}
