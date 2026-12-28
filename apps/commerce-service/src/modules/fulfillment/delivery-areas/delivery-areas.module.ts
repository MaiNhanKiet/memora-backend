import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { ADDRESS_LOOKUP } from './application/address-lookup.port';
import { DeliveryAreaUseCases } from './application/delivery-area.use-cases';
import { VietmapAddressLookup } from './infrastructure/vietmap-address-lookup.adapter';
import { DeliveryAreaGrpcController } from './presentation/delivery-area.grpc.controller';

@Module({
  imports: [AppointmentsModule],
  controllers: [DeliveryAreaGrpcController],
  providers: [
    DeliveryAreaUseCases,
    { provide: ADDRESS_LOOKUP, useClass: VietmapAddressLookup },
  ],
})
export class DeliveryAreasModule {}
