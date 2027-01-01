// gRPC contracts of the price list of the after-sales services, mirrors
// proto/after-sales/v1/service-price.proto. `false`, 0 and an empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

/** Also of the claims. Another one than of the old after-sales protos. */
export const CLAIMS_PACKAGE = 'memora.aftersales.v1';
export const SERVICE_PRICE_SERVICE_NAME = 'ServicePriceService';

/** What may cover it: see CLAIM_COVERAGES. Only PAID_MAINTENANCE has a price above 0. */
export const CARE_SERVICE_TYPES = [
  'WARRANTY',
  'FREE_MAINTENANCE',
  'PAID_MAINTENANCE',
] as const;
export type CareServiceType = (typeof CARE_SERVICE_TYPES)[number];

/** Technical limits. */
export const CARE_SERVICE_LIMITS = {
  CODE_LENGTH: 40,
  NAME_LENGTH: 150,
  NOTE_LENGTH: 500,
  PRICE_VND: 1_000_000_000,
  DAYS: 365,
} as const;

export const CARE_SERVICE_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'SERVICE_DATA_INVALID',
  /** 404 */
  NOT_FOUND: 'SERVICE_NOT_FOUND',
  /** 409 */
  CODE_TAKEN: 'SERVICE_CODE_TAKEN',
  /** 412: a paid service without a price cannot be switched on. */
  PRICE_REQUIRED: 'SERVICE_PRICE_REQUIRED',
} as const;

export interface CareService {
  serviceId: string;
  code: string;
  name: string;
  serviceType: CareServiceType;
  /** Absent: not priced yet, so it is switched off. */
  priceVnd?: string;
  /** Working days. 0: while the customer waits. */
  durationDays?: number;
  priceNote?: string;
  active?: boolean;
}

export interface CareServiceListRequest {
  actor: VerifiedActor;
  /** Also those that are switched off. */
  all?: boolean;
}

export interface CareServiceListResponse {
  items?: CareService[];
}

export interface CareServiceCreateRequest {
  actor: VerifiedActor;
  code: string;
  name: string;
  serviceType: CareServiceType;
  /** Needed for PAID_MAINTENANCE, refused for the others: they cost nothing. */
  priceVnd?: string;
  durationDays?: number;
  priceNote?: string;
}

/** Absent fields stay. The code and the type never change. */
export interface CareServiceUpdateRequest {
  actor: VerifiedActor;
  serviceId: string;
  name?: string;
  priceVnd?: string;
  durationDays?: number;
  /** Empty removes it. */
  priceNote?: string;
  active?: boolean;
}

export interface ServicePriceServiceHandler {
  listServices(
    request: CareServiceListRequest,
  ): Promise<CareServiceListResponse>;
  createService(request: CareServiceCreateRequest): Promise<CareService>;
  updateService(request: CareServiceUpdateRequest): Promise<CareService>;
}

export interface ServicePriceServiceClient {
  listServices(
    request: CareServiceListRequest,
    metadata?: Metadata,
  ): Observable<CareServiceListResponse>;
  createService(
    request: CareServiceCreateRequest,
    metadata?: Metadata,
  ): Observable<CareService>;
  updateService(
    request: CareServiceUpdateRequest,
    metadata?: Metadata,
  ): Observable<CareService>;
}
