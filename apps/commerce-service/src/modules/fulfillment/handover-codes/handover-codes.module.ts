import { Module } from '@nestjs/common';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { DELIVERY_CODES } from './application/delivery-codes.port';
import { HandoverCodeUseCase } from './application/handover-code.use-case';
import { PARCELS_ON_THE_WAY } from './application/parcels-on-the-way.port';
import { PrismaParcelsOnTheWay } from './infrastructure/prisma-parcels-on-the-way';
import { RedisDeliveryCodes } from './infrastructure/redis-delivery-codes';
import { HandoverCodeGrpcController } from './presentation/handover-code.grpc.controller';

/** The six digits a customer gives the shipper. */
@Module({
  imports: [RedisModule],
  controllers: [HandoverCodeGrpcController],
  providers: [
    HandoverCodeUseCase,
    { provide: DELIVERY_CODES, useClass: RedisDeliveryCodes },
    { provide: PARCELS_ON_THE_WAY, useClass: PrismaParcelsOnTheWay },
  ],
  exports: [DELIVERY_CODES],
})
export class HandoverCodesModule {}
