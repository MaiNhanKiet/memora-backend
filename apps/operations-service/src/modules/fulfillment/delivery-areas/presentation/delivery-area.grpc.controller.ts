import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DELIVERY_AREA_SERVICE_NAME,
  type DeliveryAreaServiceHandler,
  type GetDeliveryPlaceRequest,
  type ReverseDeliveryAddressRequest,
  type SuggestDeliveryAddressesRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { DeliveryAreaUseCases } from '../application/delivery-area.use-cases';

/** Address lookups are not user-scoped: the Gateway authenticates the caller. */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class DeliveryAreaGrpcController implements DeliveryAreaServiceHandler {
  constructor(private readonly areas: DeliveryAreaUseCases) {}

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'ListDeliveryWards')
  listDeliveryWards() {
    return Promise.resolve(this.areas.listWards());
  }

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'SuggestDeliveryAddresses')
  suggestDeliveryAddresses(request: SuggestDeliveryAddressesRequest) {
    return this.areas.suggest(request);
  }

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'GetDeliveryPlace')
  getDeliveryPlace(request: GetDeliveryPlaceRequest) {
    return this.areas.place(request);
  }

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'ReverseDeliveryAddress')
  reverseDeliveryAddress(request: ReverseDeliveryAddressRequest) {
    return this.areas.reverse(request);
  }
}
