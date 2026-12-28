// gRPC contracts of the engravings of an ordered ring (V3), mirrors
// proto/personalization/v1/ring-engraving.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type { RingEngravingStatus } from '../ordering/ordering.grpc';
import type { PricedEngravingType } from '../pricing/pricing.grpc';

export const RING_ENGRAVING_SERVICE_NAME = 'RingEngravingService';

/** What the customer has to do for one engraving. */
export const RING_ENGRAVING_STEPS = [
  /** Come to the store, or choose a print of the account. */
  'GIVE_FINGERPRINT',
  /** The print chosen in the design was not drawn yet: choose it again, or another one. */
  'CHOOSE_PRINT',
  'CONFIRM',
] as const;
export type RingEngravingStep = (typeof RING_ENGRAVING_STEPS)[number];

/** Besides ORDER_REASONS.NOT_FOUND and ORDER_REASONS.RING_NOT_FOUND. */
export const RING_ENGRAVING_REASONS = {
  /** 404: nothing is engraved in this zone. */
  NOT_FOUND: 'RING_ENGRAVING_NOT_FOUND',
  /** 409: the deposit is not paid, or the order is ready or over. */
  ORDER_NOT_PROCESSING: 'ORDER_NOT_PROCESSING',
  /** 409: text and sound wave are locked by the deposit. */
  NOT_A_FINGERPRINT: 'RING_ENGRAVING_NOT_A_FINGERPRINT',
  /** 409: the confirmation is final (PER-08). */
  CONFIRMED: 'RING_ENGRAVING_CONFIRMED',
  /** 409: not what the customer saw. Show it again. */
  CHANGED: 'RING_ENGRAVING_CHANGED',
  /** 412: a print is missing or was not drawn yet. */
  CONTENT_MISSING: 'RING_ENGRAVING_CONTENT_MISSING',
} as const;

export interface RingEngravingsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
}

export interface RingEngravingRetakeRequest extends RingEngravingsRequest {
  zoneCode: string;
}

export interface RingEngravingSourceRequest extends RingEngravingRetakeRequest {
  sourceId: string;
}

export interface RingEngravingConfirmRequest extends RingEngravingsRequest {
  engravingToken: string;
}

export interface RingEngraving {
  engravingId: string;
  engravingType: PricedEngravingType;
  zoneCode: string;
  status: RingEngravingStatus;
  nextStep?: RingEngravingStep;
  text?: string;
  font?: string;
  heightMm?: number;
  style?: string;
  segmentStartMs?: number;
  sourceId?: string;
  sourceName?: string;
  artwork?: CatalogAssetLink;
  confirmedAt?: string;
}

export interface RingEngravings {
  ringItemId: string;
  engravings?: RingEngraving[];
  engravingToken?: string;
  readyToAssign?: boolean;
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface RingEngravingServiceClient {
  getRingEngravings: Call<RingEngravingsRequest, RingEngravings>;
  useRingEngravingSource: Call<RingEngravingSourceRequest, RingEngravings>;
  confirmRingEngravings: Call<RingEngravingConfirmRequest, RingEngravings>;
  retakeRingEngraving: Call<RingEngravingRetakeRequest, RingEngravings>;
}
