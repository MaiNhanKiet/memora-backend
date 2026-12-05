import { Module } from '@nestjs/common';
import {
  PICKUP_CANCELLATION_CONTROL,
  StopOrderForCancellationUseCase,
} from './application/stop-order-for-cancellation.use-case';
import { PrismaPickupCancellationRepository } from './infrastructure/prisma-pickup-cancellation.repository';
import { AppointmentsModule } from '../appointments/appointments.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { FinalQcModule } from '../../production/final-qc/final-qc.module';
import { PICKUP_HANDOVER_REPOSITORY } from './application/pickup-handover.repository';
import { PickupHandoverUseCases } from './application/pickup-handover.use-cases';
import { PrismaPickupHandoverRepository } from './infrastructure/prisma-pickup-handover.repository';
import { PickupHandoverGrpcController } from './presentation/pickup-handover.grpc.controller';
import { GetFullOrderHandoverUseCase } from './application/get-full-order-handover.use-case';
import { HANDOVER_PROOF_REPOSITORY } from './application/handover-proof.repository';
import { PrismaHandoverProofRepository } from './infrastructure/prisma-handover-proof.repository';
import { HandoverProofGrpcController } from './presentation/handover-proof.grpc.controller';

@Module({
  imports: [OrderMilestonesModule, FinalQcModule, AppointmentsModule],
  controllers: [HandoverProofGrpcController, PickupHandoverGrpcController],
  providers: [
    StopOrderForCancellationUseCase,
    {
      provide: PICKUP_CANCELLATION_CONTROL,
      useClass: PrismaPickupCancellationRepository,
    },
    PickupHandoverUseCases,
    {
      provide: PICKUP_HANDOVER_REPOSITORY,
      useClass: PrismaPickupHandoverRepository,
    },
    GetFullOrderHandoverUseCase,
    {
      provide: HANDOVER_PROOF_REPOSITORY,
      useClass: PrismaHandoverProofRepository,
    },
  ],
  exports: [GetFullOrderHandoverUseCase],
})
export class HandoverModule {}
