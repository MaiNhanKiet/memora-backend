// gRPC contracts of fingerprints taken in the store (V3), mirrors
// proto/personalization/v1/print-capture.proto.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  CaptureDeviceMessageKind,
  CaptureDevicePresenceState,
  CaptureDeviceTransport,
  CaptureSessionStatus,
  CaptureSuggestion,
} from './fingerprint-capture.grpc';

export const PRINT_CAPTURE_SERVICE_NAME = 'PrintCaptureService';

export const PRINT_CAPTURE_LIMITS = {
  /** Technical limit: engravings that get one print. */
  ENGRAVINGS: 20,
} as const;

export const PRINT_ATTEMPT_RESULTS = [
  'PENDING_REVIEW',
  'ACCEPTED',
  'REJECTED',
] as const;
export type PrintAttemptResult = (typeof PRINT_ATTEMPT_RESULTS)[number];

export const PRINT_FAILURE_REASONS = [
  /** The device could not read the finger. */
  'CAPTURE_FAILED',
  'STAFF_REJECTED',
  /** Another attempt was accepted, or the session was closed. */
  'NOT_SELECTED',
] as const;
export type PrintFailureReason = (typeof PRINT_FAILURE_REASONS)[number];

export const PRINT_COMMAND_STATUSES = ['PUBLISHED', 'SAMPLE_RECEIVED'] as const;
export type PrintCommandStatus = (typeof PRINT_COMMAND_STATUSES)[number];

/** Besides RING_ENGRAVING_REASONS, for the order and its engravings. */
export const PRINT_CAPTURE_REASONS = {
  /** 404: also for a session that ended more than a day ago. */
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  ATTEMPT_NOT_FOUND: 'ATTEMPT_NOT_FOUND',
  /** 404 for the calls of a device. */
  DEVICE_NOT_REGISTERED: 'CAPTURE_DEVICE_NOT_REGISTERED',
  /** 400: no such device, for a new session. */
  DEVICE_UNKNOWN: 'UNKNOWN_DEVICE',
  /** 400: no session or nonce in the message, so there is nobody to answer. */
  ATTEMPT_UNPARSEABLE: 'CAPTURE_ATTEMPT_UNPARSEABLE',
  /** 412: the customer has not agreed (PER-02). */
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  /** 409: the device or the order has another open session. */
  SESSION_ALREADY_OPEN: 'SESSION_ALREADY_OPEN',
  /** 409: the same request id with something else in it. */
  REQUEST_ID_IN_USE: 'REQUEST_ID_IN_USE',
  /** 409: the session is over. */
  SESSION_NOT_OPEN: 'SESSION_NOT_OPEN',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  /** 409: a print of the session is being stored right now. */
  SESSION_BUSY: 'SESSION_BUSY',
  /** 409: nothing to decide about this attempt. */
  ATTEMPT_NOT_REVIEWABLE: 'ATTEMPT_NOT_REVIEWABLE',
  /** 409: another attempt was accepted. */
  ATTEMPT_ALREADY_ACCEPTED: 'ATTEMPT_ALREADY_ACCEPTED',
  /** 409: the device was asked and has not answered yet. */
  ATTEMPT_PENDING: 'ATTEMPT_PENDING',
  MAX_ATTEMPTS_REACHED: 'MAX_ATTEMPTS_REACHED',
  /** 429 */
  TOO_MANY_WAITING_PULLS: 'TOO_MANY_WAITING_PULLS',
} as const;

export interface PrintDeviceListRequest {
  actor: VerifiedActor;
}

export interface PrintDevice {
  deviceCode: string;
  label: string;
  presence: CaptureDevicePresenceState;
  transport?: CaptureDeviceTransport;
  firmwareVersion?: string;
  lastSeenAt?: string;
  offlineSince?: string;
  openSession?: {
    sessionId: string;
    status: CaptureSessionStatus;
    orderId: string;
    expiresAt: string;
  };
}

export interface PrintDeviceListResponse {
  devices?: PrintDevice[];
  serverTime: string;
}

export interface PrintDeviceHelloRequest {
  actor: VerifiedActor;
  deviceCode: string;
  firmwareVersion?: string;
}

export interface PrintDeviceAttemptRequest {
  actor: VerifiedActor;
  deviceCode: string;
  /** With the image: never log it. */
  payload?: Uint8Array;
}

export type PrintDeviceDone = Record<string, never>;

export interface PrintDevicePullRequest {
  actor: VerifiedActor;
  deviceCode: string;
  /** int64: a string on the wire. 0 is not on the wire. */
  after?: string;
  waitSeconds?: number;
}

export interface PrintDeviceMessage {
  seq: string;
  kind: CaptureDeviceMessageKind;
  payloadJson: string;
  createdAt: string;
}

export interface PrintDevicePullResponse {
  messages?: PrintDeviceMessage[];
  nextAfter: string;
  serverTime: string;
}

export interface PrintPlace {
  ringItemId: string;
  zoneCode: string;
}

export interface PrintSessionOpenRequest {
  actor: VerifiedActor;
  orderId: string;
  engravings?: PrintPlace[];
  deviceCode: string;
  consentVersion: string;
  consentAccepted?: boolean;
  requestId: string;
}

export interface PrintSessionListRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface PrintSessionListResponse {
  items?: PrintSession[];
}

export interface PrintSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
}

export interface PrintAttemptRequest extends PrintSessionRequest {
  attemptNo: number;
}

export interface PrintAttemptNextRequest extends PrintSessionRequest {
  requestId?: string;
}

export interface PrintSessionCompleteRequest extends PrintAttemptRequest {
  name: string;
}

export interface PrintAttempt {
  attemptNo: number;
  result: PrintAttemptResult;
  qualityScore?: number;
  suggestion?: CaptureSuggestion;
  failureReason?: PrintFailureReason;
  attemptedAt: string;
}

export interface PrintSession {
  sessionId: string;
  orderId: string;
  engravings?: PrintPlace[];
  deviceCode: string;
  status: CaptureSessionStatus;
  maxAttempts: number;
  attempts?: PrintAttempt[];
  pendingCommand?: {
    attemptNo: number;
    status: PrintCommandStatus;
    issuedAt: string;
  };
  consentVersion: string;
  createdAt: string;
  expiresAt: string;
  sourceId?: string;
  commandDelivered?: boolean;
}

export interface PrintAttemptImage {
  attemptNo: number;
  /** A credential for one minute: never log it. */
  imageUrl: string;
  expiresAt: string;
  contentType: string;
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface PrintCaptureServiceClient {
  listPrintDevices: Call<PrintDeviceListRequest, PrintDeviceListResponse>;
  sendPrintDeviceHello: Call<PrintDeviceHelloRequest, PrintDeviceDone>;
  sendPrintDeviceAttempt: Call<PrintDeviceAttemptRequest, PrintDeviceDone>;
  pullPrintDeviceMessages: Call<
    PrintDevicePullRequest,
    PrintDevicePullResponse
  >;
  openPrintSession: Call<PrintSessionOpenRequest, PrintSession>;
  listPrintSessions: Call<PrintSessionListRequest, PrintSessionListResponse>;
  getPrintSession: Call<PrintSessionRequest, PrintSession>;
  getPrintAttemptImage: Call<PrintAttemptRequest, PrintAttemptImage>;
  rejectPrintAttempt: Call<PrintAttemptRequest, PrintSession>;
  requestPrintAttempt: Call<PrintAttemptNextRequest, PrintSession>;
  closePrintSession: Call<PrintSessionRequest, PrintSession>;
  completePrintSession: Call<PrintSessionCompleteRequest, PrintSession>;
}
