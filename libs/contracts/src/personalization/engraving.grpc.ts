// gRPC contracts of the V3 engraving sources, mirrors proto/personalization/v1/engraving.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { CurrentPolicies } from './policy.grpc';
import type { ListFingerprintFramesResponse, SourceType } from './source.grpc';
import type {
  ListSoundwaveStylesResponse,
  SoundwaveWavecodeStyle,
} from './soundwave-upload.grpc';

export const PERSONALIZATION_PACKAGE = 'memora.personalization.v1';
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
  /** 412, and an issue of a design: the recording was never cleaned. Upload it again. */
  SOURCE_NOT_READY: 'ENGRAVING_SOURCE_NOT_READY',
  /** 422, and an issue of a design: the chosen part ends after the recording. */
  SEGMENT_OUT_OF_RANGE: 'ENGRAVING_SEGMENT_OUT_OF_RANGE',
  /** 422: the file is not a recording. The uploaded file is deleted, as for the next two. */
  AUDIO_UNREADABLE: 'ENGRAVING_AUDIO_UNREADABLE',
  /** 422: not 3 to 30 seconds long. */
  AUDIO_DURATION: 'ENGRAVING_AUDIO_DURATION',
  /** 422: nothing to hear in the whole recording, or in the part to draw. */
  AUDIO_SILENT: 'ENGRAVING_AUDIO_SILENT',
  /** 422: no fingerprint can be seen in the image. Take it again. */
  PRINT_UNREADABLE: 'ENGRAVING_PRINT_UNREADABLE',
  /** 422: too little of the finger for the frame, or its lines get too thin at this size. */
  PRINT_UNUSABLE: 'ENGRAVING_PRINT_UNUSABLE',
  /** 503: the Python worker does not answer. */
  WORKER_UNAVAILABLE: 'PROCESSING_WORKER_UNAVAILABLE',
  /** 409: an order that is still open is engraved with it. */
  SOURCE_IN_USE: 'ENGRAVING_SOURCE_IN_USE',
  /** An issue of a design: MEMORA does not have this font. */
  FONT_UNKNOWN: 'ENGRAVING_FONT_UNKNOWN',
  /** An issue of a design: the font has no such letter. */
  TEXT_UNSUPPORTED: 'ENGRAVING_TEXT_UNSUPPORTED',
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
  /** Of a sound wave. Absent: it was never cleaned. */
  durationMs?: number;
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

export interface EngravingWaveRequest {
  actor: VerifiedActor;
  sourceId: string;
  style?: SoundwaveWavecodeStyle;
  segmentStartMs?: number;
}

/** What will be engraved. It never says which recording it is made from. */
export interface EngravingWave {
  svg: string;
  style: SoundwaveWavecodeStyle;
  segmentStartMs: number;
}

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
  drawEngravingWave(
    request: EngravingWaveRequest,
    metadata?: Metadata,
  ): Observable<EngravingWave>;
  getEngravingPolicies(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<CurrentPolicies>;
  listWaveStyles(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<ListSoundwaveStylesResponse>;
  listPrintFrames(
    request: Record<string, never>,
    metadata?: Metadata,
  ): Observable<ListFingerprintFramesResponse>;
}
