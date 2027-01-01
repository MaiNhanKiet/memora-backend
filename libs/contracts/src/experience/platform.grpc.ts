// gRPC contracts for Experience settings, audit and files, mirrors proto/experience/v1/platform.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { AssetType } from './asset.rules';

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const PLATFORM_SETTINGS_SERVICE_NAME = 'PlatformSettingsService';

export const SETTING_REASONS = {
  /** 404: unknown key. */
  NOT_FOUND: 'SETTING_NOT_FOUND',
  /** 400: the value breaks the rule of its key. */
  INVALID_VALUE: 'SETTING_INVALID_VALUE',
  /** 409: somebody saved the key after the caller read it. */
  CHANGED: 'SETTING_CHANGED',
  /** 503 of a service that needs a setting and cannot read it. */
  UNAVAILABLE: 'SETTINGS_UNAVAILABLE',
} as const;

export interface Setting {
  key: string;
  valueJson: string;
  /** Absent when the key was never saved: `valueJson` is the default. */
  updatedAt?: string;
  updatedByUserId?: string;
}

export interface GetSettingsRequest {
  /** Empty: every key. */
  keys: string[];
}

export interface GetSettingsResponse {
  items: Setting[];
}

export interface UpdateSettingRequest {
  actor: VerifiedActor;
  key: string;
  valueJson: string;
  /** Absent: no check. '' : the caller saw a key that was never saved. */
  expectedUpdatedAt?: string;
}

export interface PlatformSettingsServiceClient {
  getSettings(
    request: GetSettingsRequest,
    metadata?: Metadata,
  ): Observable<GetSettingsResponse>;
  updateSetting(
    request: UpdateSettingRequest,
    metadata?: Metadata,
  ): Observable<Setting>;
}

export interface PlatformSettingsServiceGrpcController {
  getSettings(request: GetSettingsRequest): Promise<GetSettingsResponse>;
  updateSetting(request: UpdateSettingRequest): Promise<Setting>;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export const PLATFORM_AUDIT_SERVICE_NAME = 'PlatformAuditService';

export interface AuditLogItem {
  id: string;
  /** Absent: the system did it. */
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  changesJson?: string;
  ipAddress?: string;
  createdAt: string;
}

export interface ListAuditLogsRequest {
  actor: VerifiedActor;
  actorUserId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  /** Only events whose `changes` contain this name. */
  field?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export interface ListAuditLogsResponse {
  items: AuditLogItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PlatformAuditServiceClient {
  listAuditLogs(
    request: ListAuditLogsRequest,
    metadata?: Metadata,
  ): Observable<ListAuditLogsResponse>;
}

export interface PlatformAuditServiceGrpcController {
  listAuditLogs(request: ListAuditLogsRequest): Promise<ListAuditLogsResponse>;
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export const PLATFORM_ASSET_SERVICE_NAME = 'PlatformAssetService';

export const ASSET_REASONS = {
  /** 404: no such file, or not a file the caller may open here. */
  NOT_FOUND: 'ASSET_NOT_FOUND',
  /** 409: the row exists, the file was never sent. */
  NOT_UPLOADED: 'ASSET_NOT_UPLOADED',
  /** 503: object storage is not configured or does not answer. */
  STORAGE_UNAVAILABLE: 'ASSET_STORAGE_UNAVAILABLE',
} as const;

export interface CreateAssetUploadRequest {
  actor: VerifiedActor;
  /** A key of SERVICE_UPLOAD_RULES. */
  assetType: AssetType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Absent: private. */
  isPrivate?: boolean;
  /** A private DOCUMENT about one customer, not one of the store. */
  isPersonal?: boolean;
}

export interface CreateAssetUploadResponse {
  assetId: string;
  /** A credential until it expires: never log it. */
  uploadUrl: string;
  method: string;
  /** Must be sent exactly as they are. */
  headers: Record<string, string>;
  expiresAt: string;
}

export interface GetAssetUrlRequest {
  actor: VerifiedActor;
  assetId: string;
  /** Opens a FINGERPRINT, and nothing else, for one minute. Never set by the Gateway. */
  fingerprint?: boolean;
}

export interface GetAssetUrlResponse {
  /** A credential until it expires: never log it. */
  url: string;
  expiresAt: string;
  fileName: string;
  mimeType: string;
  /** uint64: a string on the wire (`longs: String`). */
  sizeBytes: number | string;
}

/** Ids in one ResolveAssets or DeleteAssets call. */
export const RESOLVE_ASSETS_MAX = 500;

export interface ResolveAssetsRequest {
  ids: string[];
  /** Also ask the object storage whether each file was really uploaded. */
  verifyStored: boolean;
  /** Also a link of ten minutes for private files, which must all be MODEL_3D or ARTWORK. */
  withPrivateLinks?: boolean;
}

export interface ResolvedAsset {
  id: string;
  assetType: AssetType;
  mimeType: string;
  /** uint64: a string on the wire (`longs: String`). */
  sizeBytes: number | string;
  isPrivate: boolean;
  /** Only with `verifyStored`. */
  stored?: boolean;
  /**
   * Of a public file: the same link for an hour, so browsers can cache the file. Of a private one:
   * only with `withPrivateLinks`.
   */
  url?: string;
  /** Absent: made by the system. */
  uploadedByUserId?: string;
}

/** Missing and deleted files are left out. */
export interface ResolveAssetsResponse {
  items?: ResolvedAsset[];
}

/** Missing and deleted files are skipped. */
export interface DeleteAssetsRequest {
  ids: string[];
}

export type DeleteAssetsResponse = Record<string, never>;

export const GLB_PROBLEMS = ['NOT_GLB', 'TOO_LARGE', 'CORRUPT'] as const;
export type GlbProblem = (typeof GLB_PROBLEMS)[number];

export interface ReadGlbStructureRequest {
  assetId: string;
}

export interface ReadGlbStructureResponse {
  nodeNames?: string[];
  /** Absent: `nodeNames` is complete. */
  problem?: GlbProblem;
}

export interface PlatformAssetServiceClient {
  createAssetUpload(
    request: CreateAssetUploadRequest,
    metadata?: Metadata,
  ): Observable<CreateAssetUploadResponse>;
  getAssetUrl(
    request: GetAssetUrlRequest,
    metadata?: Metadata,
  ): Observable<GetAssetUrlResponse>;
  resolveAssets(
    request: ResolveAssetsRequest,
    metadata?: Metadata,
  ): Observable<ResolveAssetsResponse>;
  deleteAssets(
    request: DeleteAssetsRequest,
    metadata?: Metadata,
  ): Observable<DeleteAssetsResponse>;
  readGlbStructure(
    request: ReadGlbStructureRequest,
    metadata?: Metadata,
  ): Observable<ReadGlbStructureResponse>;
}

export interface PlatformAssetServiceGrpcController {
  createAssetUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse>;
  getAssetUrl(request: GetAssetUrlRequest): Promise<GetAssetUrlResponse>;
  resolveAssets(request: ResolveAssetsRequest): Promise<ResolveAssetsResponse>;
  deleteAssets(request: DeleteAssetsRequest): Promise<DeleteAssetsResponse>;
  readGlbStructure(
    request: ReadGlbStructureRequest,
  ): Promise<ReadGlbStructureResponse>;
}
