import { Module } from '@nestjs/common';
import { DeliveryNotices } from '../../shared/deliveries/delivery-notices';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { DeliveryRequestsModule } from '../delivery-requests/delivery-requests.module';
import { TripNotices } from '../trip-planning/application/trip-notices';
import { SAME_DAY_REPOSITORY } from './application/same-day.repository';
import { SameDayUseCases } from './application/same-day.use-cases';
import { PrismaSameDayRepository } from './infrastructure/prisma-same-day.repository';
import { SameDayGrpcController } from './presentation/same-day.grpc.controller';

/** The requests for this very day are decided together. */
@Module({
  imports: [
    ExperienceGrpcModule,
    IamGrpcModule,
    RoadsModule,
    DeliveryRequestsModule,
  ],
  controllers: [SameDayGrpcController],
  providers: [
    SameDayUseCases,
    TripNotices,
    DeliveryNotices,
    { provide: SAME_DAY_REPOSITORY, useClass: PrismaSameDayRepository },
  ],
})
export class SameDayModule {}
