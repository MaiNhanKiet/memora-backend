import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowGuest, Public } from '@app/common';
import { DeliveryAreaGrpcClient } from '../../clients/delivery-area-grpc.client';
import {
  ApiGetDeliveryPlace,
  ApiListDeliveryWards,
  ApiReverseDeliveryAddress,
  ApiSuggestDeliveryAddresses,
} from '../docs/delivery-areas.swagger';
import {
  DeliveryPlaceParamDto,
  ReverseDeliveryAddressQueryDto,
  SuggestDeliveryAddressesQueryDto,
} from '../dto/delivery-areas.dto';

const LOOKUP_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
/** Checkout guests (X-Guest-Session) and verified guests (X-Guest-Access) enter delivery addresses too. */
const LOOKUP_GUESTS = { session: true, verified: true } as const;

@ApiTags('fulfillment-delivery-areas')
@Controller()
export class DeliveryAreasController {
  constructor(private readonly client: DeliveryAreaGrpcClient) {}

  @Public()
  @Get('delivery-areas/wards')
  @Header('Cache-Control', 'public, max-age=86400')
  @ApiListDeliveryWards()
  listWards() {
    return this.client.listWards();
  }

  @AllowGuest(LOOKUP_GUESTS)
  @Throttle(LOOKUP_THROTTLE)
  @Get('delivery-addresses/suggestions')
  @ApiSuggestDeliveryAddresses()
  suggest(@Query() query: SuggestDeliveryAddressesQueryDto) {
    return this.client.suggest({ text: query.text, wardCode: query.wardCode });
  }

  @AllowGuest(LOOKUP_GUESTS)
  @Throttle(LOOKUP_THROTTLE)
  @Get('delivery-addresses/places/:refId')
  @ApiGetDeliveryPlace()
  place(@Param() params: DeliveryPlaceParamDto) {
    return this.client.place({ refId: params.refId });
  }

  @AllowGuest(LOOKUP_GUESTS)
  @Throttle(LOOKUP_THROTTLE)
  @Get('delivery-addresses/reverse')
  @ApiReverseDeliveryAddress()
  reverse(@Query() query: ReverseDeliveryAddressQueryDto) {
    return this.client.reverse({
      latitude: query.latitude,
      longitude: query.longitude,
    });
  }
}
