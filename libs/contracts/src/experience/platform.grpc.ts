// gRPC contracts for Experience settings, audit and files, mirrors proto/experience/v1/platform.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { UploadableAssetType } from './asset.rules';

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
  assetType: UploadableAssetType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Absent: private. */
  isPrivate?: boolean;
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

export interface PlatformAssetServiceClient {
  createAssetUpload(
    request: CreateAssetUploadRequest,
    metadata?: Metadata,
  ): Observable<CreateAssetUploadResponse>;
  getAssetUrl(
    request: GetAssetUrlRequest,
    metadata?: Metadata,
  ): Observable<GetAssetUrlResponse>;
}

export interface PlatformAssetServiceGrpcController {
  createAssetUpload(
    request: CreateAssetUploadRequest,
  ): Promise<CreateAssetUploadResponse>;
  getAssetUrl(request: GetAssetUrlRequest): Promise<GetAssetUrlResponse>;
}
