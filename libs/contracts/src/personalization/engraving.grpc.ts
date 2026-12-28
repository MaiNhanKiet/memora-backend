// gRPC contracts of the V3 engraving sources, mirrors proto/personalization/v1/engraving.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { CurrentPolicies } from './policy.grpc';
import type { SourceType } from './source.grpc';
import type { ListSoundwaveStylesResponse } from './soundwave-upload.grpc';

export const ENGRAVING_SERVICE_NAME = 'EngravingService';

export const ENGRAVING_SOURCE_LIMITS = {
  NAME_LENGTH: 100,
  /** Technical limit per customer. */
  SOURCES: 100,
} as const;

export const ENGRAVING_REASONS = {
  /** 404: also for a source of somebody else, and for a deleted one. */
  SOURCE_NOT_FOUND: 'ENGRAVING_SOURCE_NOT_FOUND',
  /** 412: the customer agreed to another version of the policy. Show the current one first. */
  CONSENT_VERSION_OUTDATED: 'CONSENT_VERSION_OUTDATED',
  /** 412: not a recording this customer has uploaded completely. */
  ASSET_NOT_USABLE: 'ENGRAVING_ASSET_NOT_USABLE',
  /** 409: ENGRAVING_SOURCE_LIMITS.SOURCES. */
  LIMIT_REACHED: 'ENGRAVING_SOURCE_LIMIT_REACHED',
  /** 503: the Python worker, which knows the styles, does not answer. */
  WORKER_UNAVAILABLE: 'PROCESSING_WORKER_UNAVAILABLE',
} as const;

export interface EngravingSource {
  sourceId: string;
  sourceType: SourceType;
  name: string;
  /** Absent for a fingerprint. */
  assetId?: string;
  consentVersion: string;
  consentedAt: string;
  createdAt: string;
}

export interface EngravingSourceListRequest {
  actor: VerifiedActor;
  sourceType?: SourceType;
}

export interface EngravingSourceListResponse {
  data?: EngravingSource[];
}

export interface EngravingSourceCreateRequest {
  actor: VerifiedActor;
  assetId: string;
  name: string;
  consentVersion: string;
}

export interface EngravingSourceRenameRequest {
  actor: VerifiedActor;
  sourceId: string;
  name: string;
}

export interface EngravingSourceDeleteRequest {
  actor: VerifiedActor;
  sourceId: string;
}

export type EngravingSourceDeleteResponse = Record<string, never>;

export interface EngravingServiceClient {
  listEngravingSources(
    request: EngravingSourceListRequest,
    metadata?: Metadata,
  ): Observable<EngravingSourceListResponse>;
  createEngravingSource(
    request: EngravingSourceCreateRequest,
    metadata?: Metadata,
  ): Observable<EngravingSource>;
  renameEngravingSource(
    request: EngravingSourceRenameRequest,
    metadata?: Metadata,
  ): Observable<EngravingSource>;
  deleteEngravingSource(
    request: EngravingSourceDeleteRequest,
    metadata?: Metadata,
  ): Observable<EngravingSourceDeleteResponse>;
  getEngravingPolicies(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<CurrentPolicies>;
  listWaveStyles(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<ListSoundwaveStylesResponse>;
}
