import { Module } from '@nestjs/common';
import { CommerceOrderMilestonesModule } from '../../../grpc/commerce-order-milestones.module';
import {
  WORK_ORDER_REPOSITORY,
  JEWELER_AUTHORIZATION,
  PRODUCTION_MATERIALS,
} from './application/work-order.repository';
import { WorkOrderPlanningUseCases } from './application/work-order-planning.use-cases';
import { WorkOrderExecutionUseCases } from './application/work-order-execution.use-cases';
import { WorkOrderManagementUseCases } from './application/work-order-management.use-cases';
import { PrismaWorkOrderRepository } from './infrastructure/prisma-work-order.repository';
import { GrpcCommerceProductionMaterials } from './infrastructure/grpc-commerce-production-materials';
import { GrpcIamJewelerAuthorization } from './infrastructure/grpc-iam-jeweler-authorization';
import { WorkOrdersGrpcController } from './presentation/work-orders.grpc.controller';

@Module({
  imports: [CommerceOrderMilestonesModule],
  controllers: [WorkOrdersGrpcController],
  providers: [
    WorkOrderPlanningUseCases,
    WorkOrderExecutionUseCases,
    WorkOrderManagementUseCases,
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
    PRODUCTION_MATERIALS,
  ],
})
export class WorkOrdersModule {}
