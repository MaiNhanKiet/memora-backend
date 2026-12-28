import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  DeliveryOutOfAreaReason,
  DeliveryPlaceResponse,
  GetDeliveryPlaceRequest,
  ReverseDeliveryAddressRequest,
  ReverseDeliveryAddressResponse,
  SuggestDeliveryAddressesRequest,
  SuggestDeliveryAddressesResponse,
} from '@app/contracts';
import {
  DELIVERY_FEASIBILITY,
  type DeliveryFeasibility,
  type DeliveryPoint,
} from '../../appointments/application/delivery-feasibility.port';
import {
  ADDRESS_LOOKUP,
  type AddressLookup,
  type LookupBoundary,
} from './address-lookup.port';
import {
  DELIVERY_PROVINCE_CODE,
  DELIVERY_PROVINCE_NAME,
  isDeliveryWardCode,
  listDeliveryWards,
} from './delivery-ward-catalog';

const MAX_REF_ID_LENGTH = 512;

interface ServiceAreaView {
  readonly inServiceArea: boolean;
  readonly outOfAreaReason?: DeliveryOutOfAreaReason;
  readonly roadDistanceKm?: number;
  readonly snapDistanceMeters?: number;
}

function boundary(boundaries: readonly LookupBoundary[], type: number) {
  return boundaries.find((item) => item.type === type);
}

function optional<T>(value: T | undefined | null) {
  return value ?? undefined;
}

@Injectable()
export class DeliveryAreaUseCases {
  constructor(
    @Inject(ADDRESS_LOOKUP) private readonly lookup: AddressLookup,
    @Inject(DELIVERY_FEASIBILITY) private readonly routes: DeliveryFeasibility,
  ) {}

  listWards() {
    return listDeliveryWards();
  }

  async suggest(
    request: SuggestDeliveryAddressesRequest,
  ): Promise<SuggestDeliveryAddressesResponse> {
    const text = request.text?.trim();
    const wardCode = request.wardCode?.trim() || undefined;
    if (!text || text.length < 3 || text.length > 200)
      throw new BadRequestException('text must be 3 to 200 characters');
    if (wardCode !== undefined && !isDeliveryWardCode(wardCode))
      throw new BadRequestException('wardCode is not a served ward');
    const found = await this.lookup.suggest({ text, wardCode });
    const items = found
      .map((item) => {
        const province = boundary(item.boundaries, 0);
        const ward = boundary(item.boundaries, 2);
        return { item, province, ward };
      })
      .filter(
        ({ province, ward }) =>
          province?.id === DELIVERY_PROVINCE_CODE &&
          (ward === undefined || isDeliveryWardCode(ward.id)),
      )
      .slice(0, 10)
      .map(({ item, ward }) => ({
        refId: item.refId,
        display: item.display,
        name: item.name,
        wardCode: ward?.id,
        ward: ward?.fullName ?? ward?.name,
        provinceCode: DELIVERY_PROVINCE_CODE,
        province: DELIVERY_PROVINCE_NAME,
        oldDisplay: item.oldDisplay,
      }));
    return { items };
  }

  async place(
    request: GetDeliveryPlaceRequest,
  ): Promise<DeliveryPlaceResponse> {
    const refId = request.refId;
    if (!refId || refId.length > MAX_REF_ID_LENGTH)
      throw new BadRequestException('refId is invalid');
    const place = await this.lookup.place(refId);
    const area = await this.serviceArea(place.provinceId, {
      latitude: place.latitude,
      longitude: place.longitude,
    });
    return {
      display: place.display,
      houseNumber: place.houseNumber,
      street: place.street,
      wardCode: place.wardId,
      ward: place.ward,
      provinceCode: place.provinceId,
      province: place.province,
      latitude: place.latitude,
      longitude: place.longitude,
      ...area,
    };
  }

  async reverse(
    request: ReverseDeliveryAddressRequest,
  ): Promise<ReverseDeliveryAddressResponse> {
    const { latitude, longitude } = request;
    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    )
      throw new BadRequestException('Invalid coordinates');
    const [first] = await this.lookup.reverse({ latitude, longitude });
    if (!first) throw new NotFoundException('DELIVERY_ADDRESS_NOT_FOUND');
    const province = boundary(first.boundaries, 0);
    const ward = boundary(first.boundaries, 2);
    const area = await this.serviceArea(province?.id, { latitude, longitude });
    return {
      display: first.display,
      name: first.name,
      wardCode: ward?.id,
      ward: ward?.fullName ?? ward?.name,
      provinceCode: province?.id ?? '',
      province: province?.fullName ?? province?.name ?? '',
      oldDisplay: first.oldDisplay,
      ...area,
    };
  }

  /** Same rule as the booking check; a routing outage never fails the lookup. */
  private async serviceArea(
    provinceId: string | undefined,
    point: DeliveryPoint,
  ): Promise<ServiceAreaView> {
    if (provinceId !== DELIVERY_PROVINCE_CODE)
      return { inServiceArea: false, outOfAreaReason: 'OUTSIDE_PROVINCE' };
    try {
      const check = await this.routes.checkServiceArea(point);
      return {
        inServiceArea: check.inServiceArea,
        outOfAreaReason: optional(check.reason),
        roadDistanceKm: optional(check.roadDistanceKm),
        snapDistanceMeters: check.snapDistanceMeters,
      };
    } catch (error: unknown) {
      if (error instanceof ServiceUnavailableException)
        return { inServiceArea: false, outOfAreaReason: 'ROUTING_UNAVAILABLE' };
      throw error;
    }
  }
}
