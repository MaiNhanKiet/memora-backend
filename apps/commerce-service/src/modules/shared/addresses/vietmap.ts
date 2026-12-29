import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import { ADDRESS_LOOKUP_UNAVAILABLE } from '@app/contracts';
import { orOutage } from '../outage';
import type { RoadPoint } from '../roads/road-point';
import { storePoint } from '../roads/store-point';

const TIMEOUT_MS = 2000;
/** `type` of a boundary. 1 was the district, which is gone since the merger. */
const CITY = 0;
const WARD = 2;
/** Ho Chi Minh City at VietMap, since the merger of the provinces with Bình Dương and Bà Rịa - Vũng Tàu. */
export const DELIVERY_CITY_ID = '12';

export interface AddressArea {
  readonly id: string;
  readonly name: string;
}

export interface AddressAnswer {
  readonly display: string;
  readonly name: string;
  readonly city?: AddressArea;
  readonly ward?: AddressArea;
  /** With the names from before the merger. */
  readonly oldDisplay?: string;
}

export interface AddressSuggestion extends AddressAnswer {
  readonly refId: string;
}

export interface AddressPlace {
  readonly display: string;
  readonly houseNumber?: string;
  readonly street?: string;
  readonly wardId?: string;
  readonly ward?: string;
  readonly cityId: string;
  readonly city: string;
  readonly point: RoadPoint;
}

/**
 * The address service. 503 `ADDRESS_LOOKUP_UNAVAILABLE` when it is not configured or does not answer.
 * Its key is part of every URL, so neither a URL nor an error of `fetch` leaves this class.
 */
@Injectable()
export class Vietmap {
  private readonly logger = new Logger(Vietmap.name);

  constructor(private readonly config: ConfigService) {}

  /** Those near the store first. */
  suggest(text: string, wardId?: string): Promise<AddressSuggestion[]> {
    return this.answer(async () => {
      const store = storePoint(this.config);
      const body = await this.get('autocomplete/v4', {
        text,
        focus: `${store.lat},${store.lng}`,
        display_type: '1',
        cityId: DELIVERY_CITY_ID,
        admin_new: 'true',
        ...(wardId && { wardId }),
      });
      if (body === undefined) throw notFound();
      return listOf(body).flatMap((item) => {
        const refId = textOf(item.ref_id);
        const answer = readAnswer(item);
        return refId && answer ? [{ refId, ...answer }] : [];
      });
    });
  }

  /** 404 `DELIVERY_ADDRESS_NOT_FOUND` */
  place(refId: string): Promise<AddressPlace> {
    return this.answer(async () => {
      const body = await this.get('place/v4', { refid: refId }, [400, 404]);
      const place = isRecord(body) ? body : {};
      const display = textOf(place.display);
      const lat = numberOf(place.lat);
      const lng = numberOf(place.lng);
      if (!display || lat === undefined || lng === undefined) throw notFound();
      return {
        display,
        houseNumber: textOf(place.hs_num),
        street: textOf(place.street),
        wardId: textOf(place.ward_id),
        ward: textOf(place.ward),
        cityId: textOf(place.city_id) ?? '',
        city: textOf(place.city) ?? '',
        point: { lat, lng },
      };
    });
  }

  /** The address at a point, with the areas of today. Nothing: VietMap knows none there. */
  at({ lat, lng }: RoadPoint): Promise<AddressAnswer | undefined> {
    return this.answer(async () => {
      const body = await this.get('reverse/v4', {
        lat: String(lat),
        lng: String(lng),
        display_type: '5',
      });
      const [first] = body === undefined ? [] : listOf(body).flatMap(toAnswers);
      return first;
    });
  }

  private answer<T>(work: () => Promise<T>): Promise<T> {
    return orOutage(ADDRESS_LOOKUP_UNAVAILABLE, this.logger, work);
  }

  /** `undefined`: one of the `missing` statuses. */
  private async get(
    path: string,
    params: Record<string, string>,
    missing: readonly number[] = [404],
  ): Promise<unknown> {
    const apiKey = this.config.get<string>('commerce.vietmapApiKey');
    const baseUrl = this.config.get<string>('commerce.vietmapBaseUrl');
    if (!apiKey || !baseUrl) throw new Error('VietMap is not configured');
    const url = new URL(path, `${baseUrl.replace(/\/+$/, '')}/`);
    url.searchParams.set('apikey', apiKey);
    for (const [name, value] of Object.entries(params)) {
      url.searchParams.set(name, value);
    }
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (missing.includes(response.status)) return undefined;
    if (!response.ok) throw new Error(`VietMap answered ${response.status}`);
    return response.json();
  }
}

function notFound(): NotFoundException {
  return new NotFoundException('DELIVERY_ADDRESS_NOT_FOUND');
}

function listOf(body: unknown): Record<string, unknown>[] {
  if (!Array.isArray(body)) throw new Error('VietMap answered something else');
  return body.filter(isRecord);
}

function toAnswers(item: Record<string, unknown>): AddressAnswer[] {
  const answer = readAnswer(item);
  return answer ? [answer] : [];
}

function readAnswer(item: Record<string, unknown>): AddressAnswer | undefined {
  const display = textOf(item.display);
  if (!display) return undefined;
  const old = isRecord(item.data_old) ? item.data_old : {};
  return {
    display,
    name: textOf(item.name) ?? display,
    city: areaOf(item.boundaries, CITY),
    ward: areaOf(item.boundaries, WARD),
    oldDisplay: textOf(old.display),
  };
}

function areaOf(boundaries: unknown, type: number): AddressArea | undefined {
  const areas: unknown[] = Array.isArray(boundaries) ? boundaries : [];
  for (const area of areas) {
    if (!isRecord(area) || numberOf(area.type) !== type) continue;
    const id = textOf(area.id);
    const name = textOf(area.name);
    if (id && name) return { id, name: textOf(area.full_name) ?? name };
  }
  return undefined;
}

function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  return typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : undefined;
}

function numberOf(value: unknown): number | undefined {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number)
    ? number
    : undefined;
}
