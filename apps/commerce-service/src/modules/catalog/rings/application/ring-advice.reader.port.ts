import type { PublishedRing } from '../domain/ring-advice';
import type { NamedRing } from '../domain/ring-name';
import type { RingOffers } from '../domain/ring-offers';

export const RING_ADVICE_READER = Symbol('RING_ADVICE_READER');

/** The rings on sale with their prices and stock, read at one moment. */
export interface RingsOnSale {
  readonly rings: readonly PublishedRing[];
  readonly offers: RingOffers;
}

/** The number of queries does not depend on the number of rings. */
export interface RingAdviceReader {
  ringsOnSale(): Promise<RingsOnSale>;
  /** Every template, also those that are not published. */
  ringNames(): Promise<NamedRing[]>;
}
