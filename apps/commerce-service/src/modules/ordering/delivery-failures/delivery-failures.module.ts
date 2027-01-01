import { Module } from '@nestjs/common';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { DELIVERY_FAILURE_REPOSITORY } from './application/delivery-failure.repository';
import { ResolveDeliveryFailureUseCase } from './application/resolve-delivery-failure.use-case';
import { PrismaDeliveryFailureRepository } from './infrastructure/prisma-delivery-failure.repository';
import { DeliveryFailureGrpcController } from './presentation/delivery-failure.grpc.controller';

/** Rings that came back refused or damaged, or are lost: delivered once more, repaired or made again. */
@Module({
  imports: [OrderingSharedModule],
  controllers: [DeliveryFailureGrpcController],
  providers: [
    ResolveDeliveryFailureUseCase,
    {
      provide: DELIVERY_FAILURE_REPOSITORY,
      useClass: PrismaDeliveryFailureRepository,
    },
  ],
})
export class DeliveryFailuresModule {}
