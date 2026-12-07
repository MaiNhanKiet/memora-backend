import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import {
  DeliveryAddressSuggestionsDto,
  DeliveryPlaceDto,
  DeliveryWardsDto,
  ReverseDeliveryAddressDto,
} from '../dto/delivery-areas.dto';

function ApiAddressLookupErrors() {
  return applyDecorators(
    ApiAllowGuest({ session: true, verified: true }),
    ApiResponse({ status: 400, description: 'Invalid request' }),
    ApiResponse({ status: 429, description: 'Too many lookups from this IP' }),
    ApiResponse({
      status: 503,
      description:
        'ADDRESS_LOOKUP_UNAVAILABLE: VietMap is down, over quota or not configured. Let the customer pick a ward, type the address and drag the pin.',
    }),
  );
}

export function ApiListDeliveryWards() {
  return applyDecorators(
    ApiOperation({
      summary: 'List the wards served for home delivery (public)',
      description:
        'All 168 wards of Ho Chi Minh City. Cached for 24 hours. Wards beyond the delivery distance are still listed; the service-area check happens on pin and booking.',
    }),
    ApiSuccessResponse({ type: DeliveryWardsDto }),
    ApiResponse({ status: 503, description: 'Operations is unavailable' }),
  );
}

export function ApiSuggestDeliveryAddresses() {
  return applyDecorators(
    ApiOperation({ summary: 'Suggest delivery addresses while typing' }),
    ApiSuccessResponse({ type: DeliveryAddressSuggestionsDto }),
    ApiAddressLookupErrors(),
  );
}

export function ApiGetDeliveryPlace() {
  return applyDecorators(
    ApiOperation({
      summary: 'Get coordinates and service-area status of a suggestion',
    }),
    ApiSuccessResponse({ type: DeliveryPlaceDto }),
    ApiResponse({ status: 404, description: 'Address not found' }),
    ApiAddressLookupErrors(),
  );
}

export function ApiReverseDeliveryAddress() {
  return applyDecorators(
    ApiOperation({
      summary: 'Get the address and ward of a dropped pin',
      description: 'Call it when the pin is dropped, not while dragging.',
    }),
    ApiSuccessResponse({ type: ReverseDeliveryAddressDto }),
    ApiResponse({ status: 404, description: 'Address not found' }),
    ApiAddressLookupErrors(),
  );
}
