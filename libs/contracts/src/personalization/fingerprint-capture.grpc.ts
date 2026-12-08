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

export const CAPTURE_PENDING_COMMAND_STATUSES = [
  'PUBLISHED',
  'DELIVERED',
  'SAMPLE_RECEIVED',
] as const;
export type CapturePendingCommandStatus =
  (typeof CAPTURE_PENDING_COMMAND_STATUSES)[number];

/** The command the device was last asked for, while the session is open. */
export interface CapturePendingCommand {
  attemptNo: number;
  /** DELIVERED is reserved: no device acknowledgement exists yet, so it is never produced. */
  status: string;
  /** ISO-8601 UTC. */
  issuedAt: string;
  deliveredAt?: string;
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
  /** Set only by NextCaptureAttempt: false when the device command was not published. */
  commandDelivered?: boolean;
  pendingCommand?: CapturePendingCommand;
  attempts: CaptureAttemptSummary[];
}

export interface CreateCaptureSessionRequest {
  actor: VerifiedActor;
  orderId: string;
  consentId: string;
  deviceCode: string;
  /** Optional idempotency key (UUID). */
  requestId?: string;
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
  /** Optional idempotency key (UUID). */
  requestId?: string;
}

/** PERSO-029: ends an open session without picking (CANCELLED). */
export interface CloseCaptureSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
}

/** PERSO-044..046: USB fallback, the staff browser bridges the device. */
export const CAPTURE_DEVICE_MESSAGE_KINDS = ['commands', 'results'] as const;
export type CaptureDeviceMessageKind =
  (typeof CAPTURE_DEVICE_MESSAGE_KINDS)[number];

/** Longest long-poll wait of PullDeviceMessages, in seconds. */
export const CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS = 25;
/** Most messages returned by one PullDeviceMessages call. */
export const CAPTURE_DEVICE_PULL_MAX_LIMIT = 50;

export interface DeviceHelloRequest {
  actor: VerifiedActor;
  deviceCode: string;
  /** From the hello body; optional, invalid values are ignored (PERSO-047). Empty = not sent. */
  firmwareVersion?: string;
}

export type DeviceHelloResponse = Record<string, never>;

export interface RecordDeviceAttemptRequest {
  actor: VerifiedActor;
  deviceCode: string;
  /** Raw JSON of the MQTT attempts payload (bytes). Never log it. */
  payload: Uint8Array;
}

export type RecordDeviceAttemptResponse = Record<string, never>;

export interface PullDeviceMessagesRequest {
  actor: VerifiedActor;
  deviceCode: string;
  /** int64 as a decimal string (loader `longs: String`); "-1" = current cursor. */
  after: string;
  waitSeconds: number;
  limit: number;
}

export interface DeviceMessage {
  /** int64 as a decimal string. */
  seq: string;
  kind: string;
  /** The exact MQTT payload as JSON. */
  payloadJson: string;
  createdAt: string;
}

export interface PullDeviceMessagesResponse {
  /** gRPC omits an empty list. */
  messages?: DeviceMessage[];
  /** int64 as a decimal string. */
  nextAfter: string;
  serverTime: string;
}

/** PERSO-047: registered capture devices with presence and open session. */
export const CAPTURE_DEVICE_PRESENCE_STATES = [
  'ONLINE',
  'OFFLINE',
  'UNKNOWN',
] as const;
export type CaptureDevicePresenceState =
  (typeof CAPTURE_DEVICE_PRESENCE_STATES)[number];

/** Firmware version: printable ASCII, 1..40 chars (same rule for attempts and presence). */
export const CAPTURE_FIRMWARE_VERSION_MAX_LENGTH = 40;

export const CAPTURE_DEVICE_TRANSPORTS = ['MQTT', 'USB'] as const;
export type CaptureDeviceTransport = (typeof CAPTURE_DEVICE_TRANSPORTS)[number];

export interface ListCaptureDevicesRequest {
  actor: VerifiedActor;
}

/** The open session that occupies a device. No customer data. */
export interface CaptureDeviceOpenSession {
  sessionId: string;
  status: string;
  orderId: string;
  expiresAt: string;
}

export interface CaptureDevice {
  deviceCode: string;
  label: string;
  /** ONLINE | OFFLINE | UNKNOWN. */
  presence: string;
  /** MQTT | USB; empty when never seen. */
  transport?: string;
  firmwareVersion?: string;
  lastSeenAt?: string;
  /** Only for OFFLINE. */
  offlineSince?: string;
  /** Absent (null after proto-loader decoding) when the device is free. */
  openSession?: CaptureDeviceOpenSession | null;
}

export interface ListCaptureDevicesResponse {
  /** gRPC omits an empty list. */
  devices?: CaptureDevice[];
  serverTime: string;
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
  deviceHello(request: DeviceHelloRequest): Promise<DeviceHelloResponse>;
  recordDeviceAttempt(
    request: RecordDeviceAttemptRequest,
  ): Promise<RecordDeviceAttemptResponse>;
  pullDeviceMessages(
    request: PullDeviceMessagesRequest,
  ): Promise<PullDeviceMessagesResponse>;
  listCaptureDevices(
    request: ListCaptureDevicesRequest,
  ): Promise<ListCaptureDevicesResponse>;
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
  deviceHello(
    request: DeviceHelloRequest,
    metadata?: Metadata,
  ): Observable<DeviceHelloResponse>;
  recordDeviceAttempt(
    request: RecordDeviceAttemptRequest,
    metadata?: Metadata,
  ): Observable<RecordDeviceAttemptResponse>;
  pullDeviceMessages(
    request: PullDeviceMessagesRequest,
    metadata?: Metadata,
  ): Observable<PullDeviceMessagesResponse>;
  listCaptureDevices(
    request: ListCaptureDevicesRequest,
    metadata?: Metadata,
  ): Observable<ListCaptureDevicesResponse>;
}
