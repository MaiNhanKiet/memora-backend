// gRPC contract for Experience PlatformConfigurationService, mirrors the configuration part of
// proto/experience/v1/platform.proto (plan docs/plans/archive/platform-audit-and-configurations.md A2-A4).

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export const PLATFORM_CONFIGURATION_SERVICE_NAME =
  'PlatformConfigurationService';

/** 404: unknown key, or the key has no stored row (migration not applied). */
export const SYSTEM_CONFIGURATION_NOT_FOUND = 'SYSTEM_CONFIGURATION_NOT_FOUND';
/** 400: wrong type, outside the range or step, or breaks the hold/reminder rule. */
export const SYSTEM_CONFIGURATION_INVALID_VALUE =
  'SYSTEM_CONFIGURATION_INVALID_VALUE';
/** 409: expectedVersion is not the current version (reload and retry). */
export const SYSTEM_CONFIGURATION_CONFLICT = 'SYSTEM_CONFIGURATION_CONFLICT';
/** 409: the requestId was already used with another key, value or caller. */
export const SYSTEM_CONFIGURATION_REQUEST_ID_IN_USE = 'REQUEST_ID_IN_USE';

export const SYSTEM_CONFIGURATION_VERSION_STATUSES = [
  'ACTIVE',
  'INACTIVE',
] as const;
export type SystemConfigurationVersionStatus =
  (typeof SYSTEM_CONFIGURATION_VERSION_STATUSES)[number];

/** The ACTIVE version of one key. */
export interface SystemConfiguration {
  key: string;
  /** JSON of the value: a number for a NUMBER key, a string for a TIME or EMAIL key. */
  valueJson: string;
  /** 0 or absent when no row is stored (the registry default is in force). */
  version?: number;
  updatedAt?: string;
  updatedByUserId?: string;
}

export interface ListSystemConfigurationsRequest {
  actor: VerifiedActor;
  group?: string;
}

export interface ListSystemConfigurationsResponse {
  items: SystemConfiguration[];
}

export interface UpdateSystemConfigurationRequest {
  actor: VerifiedActor;
  key: string;
  valueJson: string;
  expectedVersion: number;
  requestId: string;
}

export interface SystemConfigurationVersion {
  key: string;
  version: number;
  valueJson: string;
  status: SystemConfigurationVersionStatus;
  effectiveFrom?: string;
  effectiveTo?: string;
  updatedByUserId?: string;
  createdAt: string;
}

export interface ListSystemConfigurationHistoryRequest {
  actor: VerifiedActor;
  key: string;
}

export interface ListSystemConfigurationHistoryResponse {
  items: SystemConfigurationVersion[];
}

export interface GetSystemConfigurationsRequest {
  keys: string[];
}

export interface GetSystemConfigurationsResponse {
  items: SystemConfiguration[];
}

export interface PlatformConfigurationServiceClient {
  listSystemConfigurations(
    request: ListSystemConfigurationsRequest,
    metadata?: Metadata,
  ): Observable<ListSystemConfigurationsResponse>;

  updateSystemConfiguration(
    request: UpdateSystemConfigurationRequest,
    metadata?: Metadata,
  ): Observable<SystemConfiguration>;

  listSystemConfigurationHistory(
    request: ListSystemConfigurationHistoryRequest,
    metadata?: Metadata,
  ): Observable<ListSystemConfigurationHistoryResponse>;

  getSystemConfigurations(
    request: GetSystemConfigurationsRequest,
    metadata?: Metadata,
  ): Observable<GetSystemConfigurationsResponse>;
}

export interface PlatformConfigurationServiceGrpcController {
  listSystemConfigurations(
    request: ListSystemConfigurationsRequest,
  ): Promise<ListSystemConfigurationsResponse>;

  updateSystemConfiguration(
    request: UpdateSystemConfigurationRequest,
  ): Promise<SystemConfiguration>;

  listSystemConfigurationHistory(
    request: ListSystemConfigurationHistoryRequest,
  ): Promise<ListSystemConfigurationHistoryResponse>;

  getSystemConfigurations(
    request: GetSystemConfigurationsRequest,
  ): Promise<GetSystemConfigurationsResponse>;
}
