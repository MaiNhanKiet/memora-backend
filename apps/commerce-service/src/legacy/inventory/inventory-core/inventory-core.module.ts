import { Module } from '@nestjs/common';
import {
  AllocateInventoryUseCase,
  ProductionMaterialsUseCases,
  ConsumeInventoryUseCase,
  HoldInventoryUseCase,
  ReleaseInventoryUseCase,
  ReserveInventoryUseCase,
  ExtendCertifiedGemstoneReservationUseCase,
  ListInventoryAllocationsUseCase,
} from './application/allocation.use-cases';
import {
  CreateCertifiedGemstoneUseCase,
  ListCertifiedGemstoneAvailabilityUseCase,
} from './application/certified-gemstone.use-cases';
import { INVENTORY_REPOSITORY } from './application/inventory.repository';
import {
  AdjustInventoryUseCase,
  ListGemstoneBatchesUseCase,
  ListInventoryMovementsUseCase,
  ListRingBlankStocksUseCase,
  ReceiveGemstoneBatchUseCase,
  ReceiveRingBlankStockUseCase,
} from './application/stock-lot.use-cases';
import { PrismaInventoryRepository } from './infrastructure/prisma-inventory.repository';
import { OperationsGrpcModule } from '../../shared/operations-grpc/operations-grpc.module';
import { MATERIAL_ALLOCATION_PROOF } from './application/material-allocation-proof.port';
import { OperationsMaterialAllocationProofReader } from './infrastructure/operations-material-allocation-proof.adapter';
import { InventoryGrpcController } from './presentation/inventory.grpc.controller';

import { CLAIM_MATERIAL_CONTEXT } from './application/claim-material-context.port';
import { GrpcClaimMaterialContext } from './infrastructure/claim-material-context.adapter';

@Module({
  imports: [OperationsGrpcModule],
  controllers: [InventoryGrpcController],
  providers: [
    { provide: CLAIM_MATERIAL_CONTEXT, useClass: GrpcClaimMaterialContext },
    ProductionMaterialsUseCases,
    ListRingBlankStocksUseCase,
    ReceiveRingBlankStockUseCase,
    ListGemstoneBatchesUseCase,
    ReceiveGemstoneBatchUseCase,
    ListCertifiedGemstoneAvailabilityUseCase,
    CreateCertifiedGemstoneUseCase,
    ListInventoryMovementsUseCase,
    AdjustInventoryUseCase,
    HoldInventoryUseCase,
    ReserveInventoryUseCase,
    ExtendCertifiedGemstoneReservationUseCase,
    ListInventoryAllocationsUseCase,
    {
      provide: MATERIAL_ALLOCATION_PROOF,
      useClass: OperationsMaterialAllocationProofReader,
    },
    AllocateInventoryUseCase,
    ConsumeInventoryUseCase,
    ReleaseInventoryUseCase,
    { provide: INVENTORY_REPOSITORY, useClass: PrismaInventoryRepository },
  ],
  exports: [INVENTORY_REPOSITORY],
})
export class InventoryCoreModule {}
