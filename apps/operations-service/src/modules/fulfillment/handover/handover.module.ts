import {
  ListOrderOperationsEventsUseCase,
  ORDER_OPERATIONS_EVENTS,
} from './application/order-operations-events';
import { PrismaOrderOperationsEventsReader } from './infrastructure/prisma-order-operations-events.reader';
import { Module } from '@nestjs/common';
import {
  PICKUP_CANCELLATION_CONTROL,
  StopOrderForCancellationUseCase,
} from './application/stop-order-for-cancellation.use-case';
import { PrismaPickupCancellationRepository } from './infrastructure/prisma-pickup-cancellation.repository';
import { AppointmentsModule } from '../appointments/appointments.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { FinalQcModule } from '../../production/final-qc/final-qc.module';
import { PICKUP_HANDOVER_REPOSITORY } from './application/pickup-handover.repository';
import { CLAIM_HANDBACK_REPOSITORY } from './application/claim-handback.repository';
import { ClaimHandbackUseCases } from './application/claim-handback.use-cases';
import { PrismaClaimHandbackRepository } from './infrastructure/prisma-claim-handback.repository';
import { PickupHandoverUseCases } from './application/pickup-handover.use-cases';
import { PrismaPickupHandoverRepository } from './infrastructure/prisma-pickup-handover.repository';
import { HandoverFollowUpWorker } from './infrastructure/handover-follow-up.worker';
import { ExperienceMemoryActivationAdapter } from './infrastructure/experience-memory-activation.adapter';
import { PickupHandoverGrpcController } from './presentation/pickup-handover.grpc.controller';
import { PickupProofModule } from './pickup-proof.module';
import { MaintenanceModule } from '../../after-sales/maintenance/maintenance.module';
import { HandoverProofGrpcController } from './presentation/handover-proof.grpc.controller';
import { ObjectStorageModule } from '../../shared/object-storage/object-storage.module';
import { PICKUP_EXCEPTION_REPOSITORY } from './application/pickup-exception.repository';
import { PickupExceptionUseCases } from './application/pickup-exception.use-cases';
import { PrismaPickupExceptionRepository } from './infrastructure/prisma-pickup-exception.repository';

@Module({
  imports: [
    OrderMilestonesModule,
    ExperienceGrpcModule,
    FinalQcModule,
    AppointmentsModule,
    DeliveryModule,
    PickupProofModule,
    MaintenanceModule,
    ObjectStorageModule,
  ],
  controllers: [HandoverProofGrpcController, PickupHandoverGrpcController],
  providers: [
    StopOrderForCancellationUseCase,
    ListOrderOperationsEventsUseCase,
    {
      provide: ORDER_OPERATIONS_EVENTS,
      useClass: PrismaOrderOperationsEventsReader,
    },
    {
      provide: PICKUP_CANCELLATION_CONTROL,
      useClass: PrismaPickupCancellationRepository,
    },
    ClaimHandbackUseCases,
    {
      provide: CLAIM_HANDBACK_REPOSITORY,
      useClass: PrismaClaimHandbackRepository,
    },
    PickupHandoverUseCases,
    HandoverFollowUpWorker,
    ExperienceMemoryActivationAdapter,
    {
      provide: PICKUP_HANDOVER_REPOSITORY,
      useClass: PrismaPickupHandoverRepository,
    },
    PickupExceptionUseCases,
    {
      provide: PICKUP_EXCEPTION_REPOSITORY,
      useClass: PrismaPickupExceptionRepository,
    },
  ],
  exports: [PickupProofModule, ClaimHandbackUseCases],
})
export class HandoverModule {}
