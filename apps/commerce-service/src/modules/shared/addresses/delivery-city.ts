import { Injectable } from '@nestjs/common';
import { pointKey, type RoadPoint } from '../roads/road-point';
import { TimedCache } from '../timed-cache';
import { DELIVERY_CITY_ID, Vietmap } from './vietmap';

const DAY_MS = 24 * 60 * 60 * 1000;
const POINTS_REMEMBERED = 10_000;

/**
 * Rings are only delivered in Ho Chi Minh City (FUL-01), whatever ward or city the customer typed. The
 * city is known by its id at VietMap and not by its name, so it is the city of today: what was Bình Dương
 * and Bà Rịa - Vũng Tàu is part of it.
 */
@Injectable()
export class DeliveryCity {
  private readonly answers = new TimedCache<boolean>(DAY_MS, POINTS_REMEMBERED);

  constructor(private readonly vietmap: Vietmap) {}

  /** 503 `ADDRESS_LOOKUP_UNAVAILABLE` when VietMap does not answer. A point without an address is not in it. */
  async includes(point: RoadPoint): Promise<boolean> {
    const key = pointKey(point);
    const known = this.answers.get(key);
    if (known !== undefined) return known;
    const address = await this.vietmap.at(point);
    const isInCity = address?.city?.id === DELIVERY_CITY_ID;
    this.answers.set(key, isInCity);
    return isInCity;
  }
}
