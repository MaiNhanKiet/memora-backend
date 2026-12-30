// gRPC contracts of the address lookups, mirrors proto/fulfillment/v1/delivery-area.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';

export const FULFILLMENT_PACKAGE = 'memora.fulfillment.v1';
export const DELIVERY_AREA_SERVICE_NAME = 'DeliveryAreaService';
/** Stable 503 message of everything that asks VietMap; the Gateway lets it through. */
export const ADDRESS_LOOKUP_UNAVAILABLE = 'ADDRESS_LOOKUP_UNAVAILABLE';

export interface DeliveryWard {
  readonly code: string;
  readonly name: string;
  readonly nameWithType: string;
  readonly type: string;
}

export type ListDeliveryWardsRequest = Record<string, never>;

export interface ListDeliveryWardsResponse {
  readonly provinceCode: string;
  readonly province: string;
  readonly version: string;
  readonly attribution: string;
  readonly wards: readonly DeliveryWard[];
}

export interface SuggestDeliveryAddressesRequest {
  readonly text: string;
  readonly wardCode?: string;
}

export interface DeliveryAddressSuggestion {
  readonly refId: string;
  readonly display: string;
  readonly name: string;
  readonly wardCode?: string;
  readonly ward?: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly oldDisplay?: string;
}

export interface SuggestDeliveryAddressesResponse {
  readonly items: readonly DeliveryAddressSuggestion[];
}

export interface GetDeliveryPlaceRequest {
  readonly refId: string;
}

/**
 * OUTSIDE_PROVINCE: the address is not in Ho Chi Minh City.
 * ROUTING_UNAVAILABLE: the address was found but the service area could not be checked.
 */
export type DeliveryOutOfAreaReason =
  'OFF_ROAD' | 'TOO_FAR' | 'OUTSIDE_PROVINCE' | 'ROUTING_UNAVAILABLE';

export interface DeliveryPlaceResponse {
  readonly display: string;
  readonly houseNumber?: string;
  readonly street?: string;
  readonly wardCode?: string;
  readonly ward?: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly inServiceArea: boolean;
  readonly outOfAreaReason?: DeliveryOutOfAreaReason;
  readonly roadDistanceKm?: number;
  readonly snapDistanceMeters?: number;
}

export interface ReverseDeliveryAddressRequest {
  readonly latitude: number;
  readonly longitude: number;
}

export interface ReverseDeliveryAddressResponse {
  readonly display: string;
  readonly name: string;
  readonly wardCode?: string;
  readonly ward?: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly oldDisplay?: string;
  readonly inServiceArea: boolean;
  readonly outOfAreaReason?: DeliveryOutOfAreaReason;
  readonly roadDistanceKm?: number;
  readonly snapDistanceMeters?: number;
}

export interface DeliveryAreaServiceHandler {
  listDeliveryWards(
    request: ListDeliveryWardsRequest,
  ): Promise<ListDeliveryWardsResponse>;
  suggestDeliveryAddresses(
    request: SuggestDeliveryAddressesRequest,
  ): Promise<SuggestDeliveryAddressesResponse>;
  getDeliveryPlace(
    request: GetDeliveryPlaceRequest,
  ): Promise<DeliveryPlaceResponse>;
  reverseDeliveryAddress(
    request: ReverseDeliveryAddressRequest,
  ): Promise<ReverseDeliveryAddressResponse>;
}

export interface DeliveryAreaServiceClient {
  listDeliveryWards(
    request: ListDeliveryWardsRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveryWardsResponse>;
  suggestDeliveryAddresses(
    request: SuggestDeliveryAddressesRequest,
    metadata?: Metadata,
  ): Observable<SuggestDeliveryAddressesResponse>;
  getDeliveryPlace(
    request: GetDeliveryPlaceRequest,
    metadata?: Metadata,
  ): Observable<DeliveryPlaceResponse>;
  reverseDeliveryAddress(
    request: ReverseDeliveryAddressRequest,
    metadata?: Metadata,
  ): Observable<ReverseDeliveryAddressResponse>;
}
