import { Module } from '@nestjs/common';
import { AddressesModule } from '../../shared/addresses/addresses.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { DeliveryAreasUseCases } from './application/delivery-areas.use-cases';
import { SERVICE_AREA } from './application/service-area.port';
import { OsrmServiceArea } from './infrastructure/osrm-service-area';
import { DeliveryAreaGrpcController } from './presentation/delivery-area.grpc.controller';

/** Finding the address of a delivery on the map. */
@Module({
  imports: [AddressesModule, RoadsModule],
  controllers: [DeliveryAreaGrpcController],
  providers: [
    DeliveryAreasUseCases,
    { provide: SERVICE_AREA, useClass: OsrmServiceArea },
  ],
})
export class DeliveryAreasModule {}
