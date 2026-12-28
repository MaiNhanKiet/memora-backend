import { ObjectStorageModule } from '../../personalization/shared/object-storage/object-storage.module';
import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { PersonalizationModule } from '../../personalization/personalization.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import {
  WORK_ORDER_REPOSITORY,
  JEWELER_AUTHORIZATION,
  PRODUCTION_MATERIALS,
} from './application/work-order.repository';
import { WorkOrderLaserUseCases } from './application/work-order-laser.use-cases';
import { CLAIM_WORK_ORDER_REPOSITORY } from './application/claim-work-order.repository';
import { ClaimWorkOrderUseCases } from './application/claim-work-order.use-cases';
import { PrismaClaimWorkOrderRepository } from './infrastructure/prisma-claim-work-order.repository';
import { WorkOrderPlanningUseCases } from './application/work-order-planning.use-cases';
import { WorkOrderExecutionUseCases } from './application/work-order-execution.use-cases';
import { WorkOrderManagementUseCases } from './application/work-order-management.use-cases';
import { JewelerWorkReadsUseCases } from './application/jeweler-work-reads.use-cases';
import { JEWELER_WORK_READS } from './application/jeweler-work-reads.repository';
import { PrismaJewelerWorkReadsRepository } from './infrastructure/prisma-jeweler-work-reads.repository';
import { PrismaWorkOrderRepository } from './infrastructure/prisma-work-order.repository';
import { GrpcCommerceProductionMaterials } from './infrastructure/commerce-production-materials.adapter';
import { GrpcIamJewelerAuthorization } from './infrastructure/iam-jeweler-authorization.adapter';
import { WorkOrdersGrpcController } from './presentation/work-orders.grpc.controller';

import { ClaimExecutionContextModule } from '../../after-sales/claims/claim-execution-context.module';

@Module({
  imports: [
    ClaimExecutionContextModule,
    OrderMilestonesModule,
    CommerceGrpcModule,
    IamGrpcModule,
    PersonalizationModule,
    ObjectStorageModule,
  ],
  controllers: [WorkOrdersGrpcController],
  providers: [
    WorkOrderPlanningUseCases,
    WorkOrderLaserUseCases,
    WorkOrderExecutionUseCases,
    WorkOrderManagementUseCases,
    JewelerWorkReadsUseCases,
    ClaimWorkOrderUseCases,
    {
      provide: JEWELER_WORK_READS,
      useClass: PrismaJewelerWorkReadsRepository,
    },
    {
      provide: CLAIM_WORK_ORDER_REPOSITORY,
      useClass: PrismaClaimWorkOrderRepository,
    },
    GrpcCommerceProductionMaterials,
    GrpcIamJewelerAuthorization,
    {
      provide: JEWELER_AUTHORIZATION,
      useExisting: GrpcIamJewelerAuthorization,
    },
    {
      provide: PRODUCTION_MATERIALS,
      useExisting: GrpcCommerceProductionMaterials,
    },
    { provide: WORK_ORDER_REPOSITORY, useClass: PrismaWorkOrderRepository },
  ],
  exports: [
    WorkOrderPlanningUseCases,
    WorkOrderManagementUseCases,
    ClaimWorkOrderUseCases,
    PRODUCTION_MATERIALS,
    GrpcIamJewelerAuthorization,
  ],
})
export class WorkOrdersModule {}
