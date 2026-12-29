import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DeliveryPlaceResponse,
  GetDeliveryPlaceRequest,
  ListDeliveryWardsResponse,
  ReverseDeliveryAddressRequest,
  ReverseDeliveryAddressResponse,
  SuggestDeliveryAddressesRequest,
  SuggestDeliveryAddressesResponse,
} from '@app/contracts';
import { DELIVERY_CITY_ID, Vietmap } from '../../../shared/addresses/vietmap';
import type { RoadPoint } from '../../../shared/roads/road-point';
import { DELIVERY_WARDS, isDeliveryWard } from '../domain/delivery-wards';
import {
  SERVICE_AREA,
  type AreaCheck,
  type ServiceArea,
} from './service-area.port';

const TEXT_LENGTH = { min: 3, max: 200 };
const REF_ID_LENGTH = 512;
const MAX_SUGGESTIONS = 10;

/** For the address form. Nothing here belongs to a user: the Gateway has checked who calls. */
@Injectable()
export class DeliveryAreasUseCases {
  constructor(
    private readonly vietmap: Vietmap,
    @Inject(SERVICE_AREA) private readonly area: ServiceArea,
  ) {}

  wards(): ListDeliveryWardsResponse {
    return DELIVERY_WARDS;
  }

  async suggest(
    request: SuggestDeliveryAddressesRequest,
  ): Promise<SuggestDeliveryAddressesResponse> {
    const text = request.text?.trim() ?? '';
    const wardId = request.wardCode?.trim() || undefined;
    if (text.length < TEXT_LENGTH.min || text.length > TEXT_LENGTH.max) {
      throw new BadRequestException('text must be 3 to 200 characters');
    }
    if (wardId && !isDeliveryWard(wardId)) {
      throw new BadRequestException('wardCode is not a served ward');
    }
    const found = await this.vietmap.suggest(text, wardId);
    return {
      items: found
        .filter(
          ({ city, ward }) =>
            city?.id === DELIVERY_CITY_ID && (!ward || isDeliveryWard(ward.id)),
        )
        .slice(0, MAX_SUGGESTIONS)
        .map(({ refId, display, name, ward, oldDisplay }) => ({
          refId,
          display,
          name,
          wardCode: ward?.id,
          ward: ward?.name,
          provinceCode: DELIVERY_WARDS.provinceCode,
          province: DELIVERY_WARDS.province,
          oldDisplay,
        })),
    };
  }

  async place({
    refId,
  }: GetDeliveryPlaceRequest): Promise<DeliveryPlaceResponse> {
    if (!refId || refId.length > REF_ID_LENGTH) {
      throw new BadRequestException('refId is invalid');
    }
    const place = await this.vietmap.place(refId);
    return {
      display: place.display,
      houseNumber: place.houseNumber,
      street: place.street,
      wardCode: place.wardId,
      ward: place.ward,
      provinceCode: place.cityId,
      province: place.city,
      latitude: place.point.lat,
      longitude: place.point.lng,
      ...(await this.check(place.cityId, place.point)),
    };
  }

  async reverse({
    latitude: lat,
    longitude: lng,
  }: ReverseDeliveryAddressRequest): Promise<ReverseDeliveryAddressResponse> {
    if (!isWithin(lat, 90) || !isWithin(lng, 180)) {
      throw new BadRequestException('Invalid coordinates');
    }
    const address = await this.vietmap.at({ lat, lng });
    if (!address) throw new NotFoundException('DELIVERY_ADDRESS_NOT_FOUND');
    const { display, name, ward, city, oldDisplay } = address;
    return {
      display,
      name,
      wardCode: ward?.id,
      ward: ward?.name,
      provinceCode: city?.id ?? '',
      province: city?.name ?? '',
      oldDisplay,
      ...(await this.check(city?.id, { lat, lng })),
    };
  }

  private async check(
    cityId: string | undefined,
    point: RoadPoint,
  ): Promise<AreaCheck> {
    return cityId === DELIVERY_CITY_ID
      ? this.area.check(point)
      : { inServiceArea: false, outOfAreaReason: 'OUTSIDE_PROVINCE' };
  }
}

function isWithin(value: number, limit: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= limit;
}
