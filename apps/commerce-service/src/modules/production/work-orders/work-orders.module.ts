import { Module } from '@nestjs/common';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { WithdrawnWorkNotices } from '../../shared/ring-production/withdrawn-work-notices';
import { ProductionSharedModule } from '../shared/production-shared.module';
import { AssignNewRingsUseCase } from './application/assign-new-rings.use-case';
import { RingsToMakeUseCases } from './application/rings-to-make.use-cases';
import {
  PRODUCTION_QUERIES,
  WORK_ORDER_REPOSITORY,
} from './application/work-order.repository';
import { WorkOrdersUseCases } from './application/work-orders.use-cases';
import { AssignNewRingsTimer } from './infrastructure/assign-new-rings.timer';
import { PrismaProductionQueries } from './infrastructure/prisma-production.queries';
import { PrismaWorkOrderRepository } from './infrastructure/prisma-work-order.repository';
import { WorkOrderStaffGrpcController } from './presentation/work-order-staff.grpc.controller';

/** What a Manager does with `production.work_orders`: who makes which ring, until when. */
@Module({
  imports: [ProductionSharedModule, IamGrpcModule],
  controllers: [WorkOrderStaffGrpcController],
  providers: [
    RingsToMakeUseCases,
    WorkOrdersUseCases,
    AssignNewRingsUseCase,
    AssignNewRingsTimer,
    WithdrawnWorkNotices,
    { provide: WORK_ORDER_REPOSITORY, useClass: PrismaWorkOrderRepository },
    { provide: PRODUCTION_QUERIES, useClass: PrismaProductionQueries },
  ],
})
export class WorkOrdersModule {}
