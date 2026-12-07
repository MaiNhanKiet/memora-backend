import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ADDRESS_LOOKUP_UNAVAILABLE } from '@app/contracts';
import type {
  AddressLookup,
  LookupBoundary,
  LookupPlace,
  LookupReverse,
  LookupSuggestion,
} from '../application/address-lookup.port';

const VIETMAP_BASE_URL = 'https://maps.vietmap.vn/api/';
const TIMEOUT_MS = 2000;
const UNAVAILABLE = ADDRESS_LOOKUP_UNAVAILABLE;

type Json = Record<string, unknown>;

function isJson(value: unknown): value is Json {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function finite(value: unknown): number | undefined {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed)
    ? parsed
    : undefined;
}

function readBoundaries(value: unknown): LookupBoundary[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isJson(item)) return [];
    const type = finite(item.type);
    const id = text(item.id);
    const name = text(item.name);
    if (type === undefined || !id || !name) return [];
    return [{ type, id, name, fullName: text(item.full_name) }];
  });
}

function readOldDisplay(value: unknown): string | undefined {
  return isJson(value) ? text(value.display) : undefined;
}

/**
 * VietMap Services (autocomplete, place, reverse) behind the AddressLookup
 * port. The API key stays in this class: it is never logged, returned, or
 * attached to an exception.
 */
@Injectable()
export class VietmapAddressLookup implements AddressLookup {
  constructor(private readonly config: ConfigService) {}

  async suggest(input: { text: string; wardCode?: string }) {
    const { latitude, longitude } = this.store();
    const body = await this.get('autocomplete/v4', {
      text: input.text,
      focus: `${latitude},${longitude}`,
      display_type: '1',
      cityId: '12',
      admin_new: 'true',
      ...(input.wardCode && { wardId: input.wardCode }),
    });
    if (!Array.isArray(body))
      throw new ServiceUnavailableException(UNAVAILABLE);
    return body.flatMap((item: unknown): LookupSuggestion[] => {
      if (!isJson(item)) return [];
      const refId = text(item.ref_id);
      const display = text(item.display);
      if (!refId || !display) return [];
      return [
        {
          refId,
          display,
          name: text(item.name) ?? display,
          boundaries: readBoundaries(item.boundaries),
          oldDisplay: readOldDisplay(item.data_old),
        },
      ];
    });
  }

  async place(refId: string): Promise<LookupPlace> {
    const body = await this.get('place/v4', { refid: refId }, true);
    const display = isJson(body) ? text(body.display) : undefined;
    const latitude = isJson(body) ? finite(body.lat) : undefined;
    const longitude = isJson(body) ? finite(body.lng) : undefined;
    if (
      !isJson(body) ||
      !display ||
      latitude === undefined ||
      longitude === undefined
    )
      throw new NotFoundException('DELIVERY_ADDRESS_NOT_FOUND');
    return {
      display,
      houseNumber: text(body.hs_num),
      street: text(body.street),
      wardId: text(body.ward_id),
      ward: text(body.ward),
      provinceId: text(body.city_id) ?? '',
      province: text(body.city) ?? '',
      latitude,
      longitude,
    };
  }

  async reverse(point: { latitude: number; longitude: number }) {
    const body = await this.get('reverse/v4', {
      lat: String(point.latitude),
      lng: String(point.longitude),
      display_type: '5',
    });
    if (!Array.isArray(body))
      throw new ServiceUnavailableException(UNAVAILABLE);
    return body.flatMap((item: unknown): LookupReverse[] => {
      if (!isJson(item)) return [];
      const display = text(item.display);
      if (!display) return [];
      return [
        {
          display,
          name: text(item.name) ?? display,
          boundaries: readBoundaries(item.boundaries),
          oldDisplay: readOldDisplay(item.data_old),
        },
      ];
    });
  }

  private store() {
    const latitude = this.config.get<number>(
      'operations.deliveryRouting.storeLatitude',
    );
    const longitude = this.config.get<number>(
      'operations.deliveryRouting.storeLongitude',
    );
    if (latitude === undefined || longitude === undefined)
      throw new ServiceUnavailableException(UNAVAILABLE);
    return { latitude, longitude };
  }

  private async get(
    path: string,
    params: Record<string, string>,
    notFoundOn4xx = false,
  ): Promise<unknown> {
    const apiKey = this.config.get<string>('operations.vietmapApiKey');
    if (!apiKey) throw new ServiceUnavailableException(UNAVAILABLE);
    const url = new URL(path, VIETMAP_BASE_URL);
    url.searchParams.set('apikey', apiKey);
    for (const [name, value] of Object.entries(params))
      url.searchParams.set(name, value);
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'error',
      });
    } catch {
      // The error is dropped on purpose: it may carry the request URL (and key).
      throw new ServiceUnavailableException(UNAVAILABLE);
    }
    if (response.status === 404 || (notFoundOn4xx && response.status === 400))
      throw new NotFoundException('DELIVERY_ADDRESS_NOT_FOUND');
    if (!response.ok) throw new ServiceUnavailableException(UNAVAILABLE);
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new ServiceUnavailableException(UNAVAILABLE);
    }
  }
}
