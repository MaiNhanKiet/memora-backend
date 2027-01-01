import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { ProductionNotices } from './application/production-notices';
import { WORK_ORDER_READER } from './application/work-order-reader.port';
import { WorkOrderViews } from './application/work-order-views';
import { PrismaWorkOrderReader } from './infrastructure/prisma-work-order.reader';

/** What every feature of Production needs: finding, showing and telling of a work order. */
@Module({
  imports: [ExperienceGrpcModule],
  providers: [
    WorkOrderViews,
    ProductionNotices,
    { provide: WORK_ORDER_READER, useClass: PrismaWorkOrderReader },
  ],
  exports: [WorkOrderViews, ProductionNotices, ExperienceGrpcModule],
})
export class ProductionSharedModule {}
