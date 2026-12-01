// gRPC contract for fingerprint capture sessions, mirrors
// proto/personalization/v1/personalization.proto (FingerprintCaptureService).

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export const PERSONALIZATION_FINGERPRINT_CAPTURE_SERVICE_NAME =
  'FingerprintCaptureService';

export const CAPTURE_MAX_ATTEMPTS = 3;

export const CAPTURE_SESSION_STATUSES = [
  'CREATED',
  'IN_PROGRESS',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type CaptureSessionStatus = (typeof CAPTURE_SESSION_STATUSES)[number];

export const CAPTURE_ATTEMPT_RESULTS = [
  'PENDING_REVIEW',
  'ACCEPTED',
  'REJECTED',
  'ERROR',
] as const;
export type CaptureAttemptResult = (typeof CAPTURE_ATTEMPT_RESULTS)[number];

/** Threshold suggestion only; the capture staff decides. */
export const CAPTURE_SUGGESTIONS = ['PASS', 'LOW_QUALITY'] as const;
export type CaptureSuggestion = (typeof CAPTURE_SUGGESTIONS)[number];

export interface CaptureAttemptSummary {
  attemptNo: number;
  result: string;
  qualityScore?: number;
  attemptedAt: string;
  /** PASS | LOW_QUALITY. */
  suggestion?: string;
  /** Only for REJECTED / ERROR: CAPTURE_FAILED | STAFF_REJECTED | NOT_SELECTED | EXPIRED. */
  failureReason?: string;
}

export interface CaptureSession {
  sessionId: string;
  orderId: string;
  consentId: string;
  deviceCode: string;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  expiresAt: string;
  createdAt: string;
  /** Set once COMPLETED. */
  acceptedSourceId?: string;
  /** Processing status of the accepted source. */
  sourceStatus?: string;
  /** Set only when the processing failed. */
  sourceFailureCode?: string;
  attempts: CaptureAttemptSummary[];
}

export interface CreateCaptureSessionRequest {
  actor: VerifiedActor;
  orderId: string;
  consentId: string;
  deviceCode: string;
}

export interface ListOrderCaptureSessionsRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface ListOrderCaptureSessionsResponse {
  /** gRPC omits an empty list. */
  items?: CaptureSession[];
}

export interface GetCaptureSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
}

export interface CompleteCaptureSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
  /** The PENDING_REVIEW attempt the staff accepts. */
  attemptNo: number;
}

export interface GetCaptureAttemptImageRequest {
  actor: VerifiedActor;
  sessionId: string;
  attemptNo: number;
}

export interface CaptureAttemptImage {
  attemptNo: number;
  /** Presigned GET URL, valid 60 s. Never log it. */
  imageUrl: string;
  expiresAt: string;
  contentType: string;
}

export interface RejectCaptureAttemptRequest {
  actor: VerifiedActor;
  sessionId: string;
  attemptNo: number;
}

/** PERSO-028: publishes a `next` command to the device; stores nothing. */
export interface NextCaptureAttemptRequest {
  actor: VerifiedActor;
  sessionId: string;
}

/** PERSO-029: ends an open session without picking (CANCELLED). */
export interface CloseCaptureSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
}

export interface FingerprintCaptureServiceHandler {
  createCaptureSession(
    request: CreateCaptureSessionRequest,
  ): Promise<CaptureSession>;
  getCaptureSession(request: GetCaptureSessionRequest): Promise<CaptureSession>;
  listOrderCaptureSessions(
    request: ListOrderCaptureSessionsRequest,
  ): Promise<ListOrderCaptureSessionsResponse>;
  completeCaptureSession(
    request: CompleteCaptureSessionRequest,
  ): Promise<CaptureSession>;
  getCaptureAttemptImage(
    request: GetCaptureAttemptImageRequest,
  ): Promise<CaptureAttemptImage>;
  rejectCaptureAttempt(
    request: RejectCaptureAttemptRequest,
  ): Promise<CaptureSession>;
  nextCaptureAttempt(
    request: NextCaptureAttemptRequest,
  ): Promise<CaptureSession>;
  closeCaptureSession(
    request: CloseCaptureSessionRequest,
  ): Promise<CaptureSession>;
}

export interface PersonalizationFingerprintCaptureServiceClient {
  createCaptureSession(
    request: CreateCaptureSessionRequest,
    metadata?: Metadata,
  ): Observable<CaptureSession>;
  getCaptureSession(
    request: GetCaptureSessionRequest,
    metadata?: Metadata,
  ): Observable<CaptureSession>;
  listOrderCaptureSessions(
    request: ListOrderCaptureSessionsRequest,
    metadata?: Metadata,
  ): Observable<ListOrderCaptureSessionsResponse>;
  completeCaptureSession(
    request: CompleteCaptureSessionRequest,
    metadata?: Metadata,
  ): Observable<CaptureSession>;
  getCaptureAttemptImage(
    request: GetCaptureAttemptImageRequest,
    metadata?: Metadata,
  ): Observable<CaptureAttemptImage>;
  rejectCaptureAttempt(
    request: RejectCaptureAttemptRequest,
    metadata?: Metadata,
  ): Observable<CaptureSession>;
  nextCaptureAttempt(
    request: NextCaptureAttemptRequest,
    metadata?: Metadata,
  ): Observable<CaptureSession>;
  closeCaptureSession(
    request: CloseCaptureSessionRequest,
    metadata?: Metadata,
  ): Observable<CaptureSession>;
}
