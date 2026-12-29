import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DELIVERY_AREA_SERVICE_NAME,
  type DeliveryAreaServiceHandler,
  type DeliveryPlaceResponse,
  type GetDeliveryPlaceRequest,
  type ListDeliveryWardsResponse,
  type ReverseDeliveryAddressRequest,
  type ReverseDeliveryAddressResponse,
  type SuggestDeliveryAddressesRequest,
  type SuggestDeliveryAddressesResponse,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DeliveryAreasUseCases } from '../application/delivery-areas.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DeliveryAreaGrpcController implements DeliveryAreaServiceHandler {
  constructor(private readonly areas: DeliveryAreasUseCases) {}

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'ListDeliveryWards')
  listDeliveryWards(): Promise<ListDeliveryWardsResponse> {
    return Promise.resolve(this.areas.wards());
  }

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'SuggestDeliveryAddresses')
  suggestDeliveryAddresses(
    request: SuggestDeliveryAddressesRequest,
  ): Promise<SuggestDeliveryAddressesResponse> {
    return this.areas.suggest(request);
  }

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'GetDeliveryPlace')
  getDeliveryPlace(
    request: GetDeliveryPlaceRequest,
  ): Promise<DeliveryPlaceResponse> {
    return this.areas.place(request);
  }

  @GrpcMethod(DELIVERY_AREA_SERVICE_NAME, 'ReverseDeliveryAddress')
  reverseDeliveryAddress(
    request: ReverseDeliveryAddressRequest,
  ): Promise<ReverseDeliveryAddressResponse> {
    return this.areas.reverse(request);
  }
}
