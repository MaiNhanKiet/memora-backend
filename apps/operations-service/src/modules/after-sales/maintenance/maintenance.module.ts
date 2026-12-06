import { Module } from '@nestjs/common';
import { PickupProofModule } from '../../fulfillment/handover/pickup-proof.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { MAINTENANCE_REPOSITORY } from './application/maintenance.repository';
import { MaintenanceUseCases } from './application/maintenance.use-cases';
import { PrismaMaintenanceRepository } from './infrastructure/prisma-maintenance.repository';
import { MaintenanceGrpcController } from './presentation/maintenance.grpc.controller';

@Module({
  imports: [OrderMilestonesModule, PickupProofModule],
  controllers: [MaintenanceGrpcController],
  providers: [
    MaintenanceUseCases,
    { provide: MAINTENANCE_REPOSITORY, useClass: PrismaMaintenanceRepository },
  ],
  exports: [MaintenanceUseCases],
})
export class MaintenanceModule {}
