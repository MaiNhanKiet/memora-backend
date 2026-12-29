import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { HandoverCodesModule } from '../handover-codes/handover-codes.module';
import { ArrivalNotices } from '../shared/application/arrival-notices';
import { DeliveryDayNotices } from './application/delivery-day-notices';
import { DELIVERY_RESULT_REPOSITORY } from './application/delivery-result.repository';
import { DeliveryResultsUseCases } from './application/delivery-results.use-cases';
import { OWN_TRIP_READER } from './application/own-trip.reader';
import { OWN_TRIP_REPOSITORY } from './application/own-trip.repository';
import { OwnTripsUseCases } from './application/own-trips.use-cases';
import { PrismaDeliveryResultRepository } from './infrastructure/prisma-delivery-result.repository';
import { PrismaOwnTripReader } from './infrastructure/prisma-own-trip.reader';
import { PrismaOwnTripRepository } from './infrastructure/prisma-own-trip.repository';
import { ShipperTripGrpcController } from './presentation/shipper-trip.grpc.controller';

/** The day of a shipper: the own trips, from the parcels in the store to the last customer. */
@Module({
  imports: [ExperienceGrpcModule, HandoverCodesModule],
  controllers: [ShipperTripGrpcController],
  providers: [
    OwnTripsUseCases,
    DeliveryResultsUseCases,
    DeliveryDayNotices,
    ArrivalNotices,
    { provide: OWN_TRIP_READER, useClass: PrismaOwnTripReader },
    { provide: OWN_TRIP_REPOSITORY, useClass: PrismaOwnTripRepository },
    {
      provide: DELIVERY_RESULT_REPOSITORY,
      useClass: PrismaDeliveryResultRepository,
    },
  ],
})
export class ShipperTripsModule {}
