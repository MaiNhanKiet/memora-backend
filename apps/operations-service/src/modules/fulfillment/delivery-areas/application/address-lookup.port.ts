export const ADDRESS_LOOKUP = Symbol('ADDRESS_LOOKUP');

/** type 0 = province, 1 = district (absent in the two-level format), 2 = ward. */
export interface LookupBoundary {
  readonly type: number;
  readonly id: string;
  readonly name: string;
  readonly fullName?: string;
}

export interface LookupSuggestion {
  readonly refId: string;
  readonly display: string;
  readonly name: string;
  readonly boundaries: readonly LookupBoundary[];
  readonly oldDisplay?: string;
}

export interface LookupPlace {
  readonly display: string;
  readonly houseNumber?: string;
  readonly street?: string;
  readonly wardId?: string;
  readonly ward?: string;
  readonly provinceId: string;
  readonly province: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface LookupReverse {
  readonly display: string;
  readonly name: string;
  readonly boundaries: readonly LookupBoundary[];
  readonly oldDisplay?: string;
}

/**
 * Outbound address lookup. Throws ServiceUnavailableException
 * (`ADDRESS_LOOKUP_UNAVAILABLE`) when the provider is unconfigured or failing
 * and NotFoundException when it has no match.
 */
export interface AddressLookup {
  suggest(input: {
    text: string;
    wardCode?: string;
  }): Promise<readonly LookupSuggestion[]>;
  place(refId: string): Promise<LookupPlace>;
  reverse(point: {
    latitude: number;
    longitude: number;
  }): Promise<readonly LookupReverse[]>;
}
