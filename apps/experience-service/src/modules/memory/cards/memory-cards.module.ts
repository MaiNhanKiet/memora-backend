import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { OperationsGrpcModule } from '../../shared/operations-grpc/operations-grpc.module';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import {
  ActivateCardUseCase,
  ProvisionMemoryCardUseCase,
} from './application/card-lifecycle.use-cases';
import {
  ChangePinUseCase,
  ResetPinUseCase,
  SetupPinUseCase,
} from './application/card-pin.use-cases';
import {
  GetCardByRingItemIdUseCase,
  GetCardDetailUseCase,
  ListMyCardsUseCase,
} from './application/card-query.use-cases';
import { MEMORY_ACTIVATION_ELIGIBILITY } from './application/memory-activation-eligibility.port';
import { MEMORY_CARD_REPOSITORY } from './application/memory-card.repository';
import { MEMORY_PROVISIONING_RING } from './application/memory-provisioning-ring.port';
import { PinHasher } from './application/pin-hasher';
import { GrpcMemoryActivationEligibility } from './infrastructure/memory-activation-eligibility.adapter';
import { GrpcMemoryProvisioningRingReader } from './infrastructure/memory-provisioning-ring.adapter';
import { PrismaMemoryCardRepository } from './infrastructure/prisma-memory-card.repository';
import { MemoryCardGrpcController } from './presentation/memory-card.grpc.controller';

@Module({
  imports: [PrismaModule, CommerceGrpcModule, OperationsGrpcModule],
  controllers: [MemoryCardGrpcController],
  providers: [
    PinHasher,
    ListMyCardsUseCase,
    GetCardDetailUseCase,
    GetCardByRingItemIdUseCase,
    ProvisionMemoryCardUseCase,
    ActivateCardUseCase,
    SetupPinUseCase,
    ChangePinUseCase,
    ResetPinUseCase,
    { provide: MEMORY_CARD_REPOSITORY, useClass: PrismaMemoryCardRepository },
    {
      provide: MEMORY_PROVISIONING_RING,
      useClass: GrpcMemoryProvisioningRingReader,
    },
    {
      provide: MEMORY_ACTIVATION_ELIGIBILITY,
      useClass: GrpcMemoryActivationEligibility,
    },
  ],
  exports: [MEMORY_CARD_REPOSITORY, PinHasher],
})
export class MemoryCardsModule {}
