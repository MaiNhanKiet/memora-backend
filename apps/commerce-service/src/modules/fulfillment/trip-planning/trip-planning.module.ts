import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { DAY_PLAN_REPOSITORY } from './application/day-plan.repository';
import { DayPlansUseCases } from './application/day-plans.use-cases';
import { TripNotices } from './application/trip-notices';
import { TripViews } from './application/trip-views';
import { TRIP_READER } from './application/trip.reader';
import { TRIP_REPOSITORY } from './application/trip.repository';
import { TripsUseCases } from './application/trips.use-cases';
import { DayPlanningTimer } from './infrastructure/day-planning.timer';
import { PrismaDayPlanRepository } from './infrastructure/prisma-day-plan.repository';
import { PrismaTripReader } from './infrastructure/prisma-trip.reader';
import { PrismaTripRepository } from './infrastructure/prisma-trip.repository';
import { TripPlanningGrpcController } from './presentation/trip-planning.grpc.controller';

/** The trips of the shippers, from the plan of a day until they leave the store. */
@Module({
  imports: [ExperienceGrpcModule, IamGrpcModule, RoadsModule],
  controllers: [TripPlanningGrpcController],
  providers: [
    TripsUseCases,
    DayPlansUseCases,
    TripViews,
    TripNotices,
    DayPlanningTimer,
    { provide: TRIP_READER, useClass: PrismaTripReader },
    { provide: TRIP_REPOSITORY, useClass: PrismaTripRepository },
    { provide: DAY_PLAN_REPOSITORY, useClass: PrismaDayPlanRepository },
  ],
})
export class TripPlanningModule {}
