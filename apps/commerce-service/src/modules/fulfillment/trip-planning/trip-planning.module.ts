import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { HandoverCodesModule } from '../handover-codes/handover-codes.module';
import { ArrivalNotices } from '../shared/application/arrival-notices';
import { DAY_PLAN_REPOSITORY } from './application/day-plan.repository';
import { DayPlansUseCases } from './application/day-plans.use-cases';
import { LATE_TRIPS } from './application/late-trips.port';
import { LateTripsUseCase } from './application/late-trips.use-case';
import { TripNotices } from './application/trip-notices';
import { TripViews } from './application/trip-views';
import { TRIP_READER } from './application/trip.reader';
import { TRIP_REPOSITORY } from './application/trip.repository';
import { TripsUseCases } from './application/trips.use-cases';
import { DayPlanningTimer } from './infrastructure/day-planning.timer';
import { LateTripsTimer } from './infrastructure/late-trips.timer';
import { PrismaDayPlanRepository } from './infrastructure/prisma-day-plan.repository';
import { PrismaLateTrips } from './infrastructure/prisma-late-trips';
import { PrismaTripReader } from './infrastructure/prisma-trip.reader';
import { PrismaTripRepository } from './infrastructure/prisma-trip.repository';
import { TripPlanningGrpcController } from './presentation/trip-planning.grpc.controller';

/** The trips of the shippers as the Manager sees them, from the plan of a day until they are closed. */
@Module({
  imports: [
    ExperienceGrpcModule,
    IamGrpcModule,
    RoadsModule,
    HandoverCodesModule,
  ],
  controllers: [TripPlanningGrpcController],
  providers: [
    TripsUseCases,
    DayPlansUseCases,
    TripViews,
    TripNotices,
    ArrivalNotices,
    LateTripsUseCase,
    LateTripsTimer,
    DayPlanningTimer,
    { provide: TRIP_READER, useClass: PrismaTripReader },
    { provide: TRIP_REPOSITORY, useClass: PrismaTripRepository },
    { provide: LATE_TRIPS, useClass: PrismaLateTrips },
    { provide: DAY_PLAN_REPOSITORY, useClass: PrismaDayPlanRepository },
  ],
})
export class TripPlanningModule {}
