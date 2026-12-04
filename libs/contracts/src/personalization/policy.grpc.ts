// gRPC contract for the public Personalization policy versions, mirrors proto/personalization/v1/personalization.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';

export const PERSONALIZATION_POLICY_SERVICE_NAME = 'PolicyService';

export type GetCurrentPoliciesRequest = Record<string, never>;

export interface CurrentPolicies {
  consentPolicyVersion: string;
  privacyNoticeVersion: string;
}

export interface PolicyServiceHandler {
  getCurrentPolicies(
    request: GetCurrentPoliciesRequest,
  ): Promise<CurrentPolicies>;
}

export interface PersonalizationPolicyServiceClient {
  getCurrentPolicies(
    request: GetCurrentPoliciesRequest,
    metadata?: Metadata,
  ): Observable<CurrentPolicies>;
}
