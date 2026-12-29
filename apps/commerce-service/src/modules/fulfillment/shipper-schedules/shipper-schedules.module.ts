import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { SHIPPER_SCHEDULE_REPOSITORY } from './application/shipper-schedule.repository';
import { ShipperSchedulesUseCases } from './application/shipper-schedules.use-cases';
import { PrismaShipperScheduleRepository } from './infrastructure/prisma-shipper-schedule.repository';
import { ShipperScheduleGrpcController } from './presentation/shipper-schedule.grpc.controller';

/** What a Manager says about when the shippers work. */
@Module({
  imports: [ExperienceGrpcModule, IamGrpcModule, RoadsModule],
  controllers: [ShipperScheduleGrpcController],
  providers: [
    ShipperSchedulesUseCases,
    {
      provide: SHIPPER_SCHEDULE_REPOSITORY,
      useClass: PrismaShipperScheduleRepository,
    },
  ],
})
export class ShipperSchedulesModule {}
