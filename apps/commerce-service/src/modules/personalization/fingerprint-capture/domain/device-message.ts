import { isUUID } from 'class-validator';
import { isRecord } from '@app/common';
import {
  CAPTURE_MAX_ATTEMPTS,
  type CaptureDeviceMessageKind,
  type CaptureSessionStatus,
  type CaptureSuggestion,
  type PrintAttemptResult,
} from '@app/contracts';
import { CaptureRefusal } from './capture-refusal';
import {
  suggestionOf,
  type CaptureAttempt,
  type CaptureSession,
} from './capture-session';

// The messages of the real device (docs/api/personalization/fingerprint-capture-mqtt.md). Its
// program is not ours to change: a new or renamed field here breaks it.

export interface StartCommand {
  readonly type: 'start';
  readonly sessionId: string;
  readonly expiresAt: string;
  readonly maxAttempts: number;
  /** Absent when it is sent again after a hello. */
  readonly requestId?: string;
}

export interface NextCommand {
  readonly type: 'next';
  readonly sessionId: string;
  readonly attemptNo: number;
  readonly requestId?: string;
}

/** The device goes back to waiting. It ends an expired session by itself. */
export interface EndCommand {
  readonly type: 'end';
  readonly sessionId: string;
  readonly status: 'COMPLETED' | 'FAILED' | 'CANCELLED';
  readonly acceptedAttemptNo?: number;
}

export type DeviceResult =
  | {
      readonly sessionId: string;
      readonly nonce: string;
      readonly ok: true;
      readonly attemptNo: number;
      readonly result: PrintAttemptResult;
      readonly suggestion?: CaptureSuggestion;
      readonly reason?: 'STAFF_REJECTED';
      readonly remainingAttempts: number;
      readonly sessionStatus: CaptureSessionStatus;
    }
  | {
      readonly sessionId: string;
      readonly nonce: string;
      readonly ok: false;
      readonly error: string;
    };

/** `kind` is the last part of the MQTT topic. */
export type DeviceMessage = { readonly kind: CaptureDeviceMessageKind } & (
  | {
      readonly kind: 'commands';
      readonly payload: StartCommand | NextCommand | EndCommand;
    }
  | { readonly kind: 'results'; readonly payload: DeviceResult }
);

export function startMessage(
  { id, expiresAt, requestId }: CaptureSession,
  { isRepeated = false } = {},
): DeviceMessage {
  return {
    kind: 'commands',
    payload: {
      type: 'start',
      sessionId: id,
      expiresAt: new Date(expiresAt).toISOString(),
      maxAttempts: CAPTURE_MAX_ATTEMPTS,
      ...(!isRepeated && { requestId }),
    },
  };
}

export function endMessage(
  sessionId: string,
  status: EndCommand['status'],
  acceptedAttemptNo?: number,
): DeviceMessage {
  return {
    kind: 'commands',
    payload: {
      type: 'end',
      sessionId,
      status,
      ...(acceptedAttemptNo !== undefined && { acceptedAttemptNo }),
    },
  };
}

/** What became of a message of the device. */
export function recordedMessage(
  { id, status }: CaptureSession,
  attempt: CaptureAttempt,
): DeviceMessage {
  const suggestion = suggestionOf(attempt);
  return {
    kind: 'results',
    payload: {
      sessionId: id,
      nonce: attempt.nonce,
      ok: true,
      attemptNo: attempt.attemptNo,
      result: attempt.result,
      ...(suggestion && { suggestion }),
      remainingAttempts:
        attempt.result === 'ACCEPTED'
          ? 0
          : Math.max(0, CAPTURE_MAX_ATTEMPTS - attempt.attemptNo),
      sessionStatus: status,
    },
  };
}

export function staffRejectedMessage(
  { id, status, attempts }: CaptureSession,
  { nonce, attemptNo }: CaptureAttempt,
): DeviceMessage {
  return {
    kind: 'results',
    payload: {
      sessionId: id,
      nonce,
      ok: true,
      attemptNo,
      result: 'REJECTED',
      reason: 'STAFF_REJECTED',
      remainingAttempts: Math.max(0, CAPTURE_MAX_ATTEMPTS - attempts.length),
      sessionStatus: status,
    },
  };
}

export function errorMessage(
  { sessionId, nonce }: { readonly sessionId: string; readonly nonce: string },
  error: string,
): DeviceMessage {
  return { kind: 'results', payload: { sessionId, nonce, ok: false, error } };
}

/** The limit of the broker; anything larger is dropped without being read. */
const MAX_PAYLOAD_BYTES = 262_144;
const MAX_IMAGE_BYTES = 180_000;
const MAX_IMAGE_BASE64 = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const FIRMWARE_VERSION = /^[\x20-\x7E]{1,40}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export interface DeviceAttempt {
  readonly sessionId: string;
  readonly nonce: string;
  readonly qualityScore: number;
  readonly imageBase64?: string;
}

/** Undefined: there is no session or nonce to answer to. `isValid` false: something else is wrong. */
export function readAttempt(
  payload: Buffer,
): (DeviceAttempt & { readonly isValid: boolean }) | undefined {
  if (payload.byteLength > MAX_PAYLOAD_BYTES) return undefined;
  const body = readJson(payload);
  if (!isRecord(body)) return undefined;
  const { sessionId, nonce, imageBase64, firmwareVersion } = body;
  if (
    typeof sessionId !== 'string' ||
    !isUUID(sessionId) ||
    typeof nonce !== 'string' ||
    !NONCE.test(nonce)
  ) {
    return undefined;
  }
  // Without an image the device could not read the finger, and may leave the score out.
  const hasImage = imageBase64 !== undefined && imageBase64 !== '';
  const qualityScore =
    body.qualityScore === undefined && !hasImage ? 0 : body.qualityScore;
  const isScore =
    typeof qualityScore === 'number' &&
    Number.isFinite(qualityScore) &&
    qualityScore >= 0 &&
    qualityScore <= 1000;
  const isImage = !hasImage || typeof imageBase64 === 'string';
  return {
    sessionId: sessionId.toLowerCase(),
    nonce,
    qualityScore: isScore ? qualityScore : 0,
    imageBase64: hasImage && isImage ? imageBase64 : undefined,
    isValid:
      isScore &&
      isImage &&
      (firmwareVersion === undefined ||
        readFirmwareVersion(firmwareVersion) !== undefined),
  };
}

/** The BMP of an attempt. Undefined: the device could not read the finger. */
export function readImage({ imageBase64 }: DeviceAttempt): Buffer | undefined {
  if (imageBase64 === undefined) return undefined;
  if (imageBase64.length > MAX_IMAGE_BASE64) {
    throw new CaptureRefusal('IMAGE_TOO_LARGE');
  }
  const isBase64 = imageBase64.length % 4 === 0 && BASE64.test(imageBase64);
  const image = Buffer.from(isBase64 ? imageBase64 : '', 'base64');
  if (image.length > MAX_IMAGE_BYTES) {
    throw new CaptureRefusal('IMAGE_TOO_LARGE');
  }
  // `BM`, then the size of the whole file: a cut transfer is found here.
  const isBmp =
    image.length >= 6 &&
    image.toString('latin1', 0, 2) === 'BM' &&
    image.readUInt32LE(2) === image.length;
  if (!isBmp) throw new CaptureRefusal('INVALID_MESSAGE');
  return image;
}

export function readFirmwareVersion(value: unknown): string | undefined {
  return typeof value === 'string' && FIRMWARE_VERSION.test(value)
    ? value
    : undefined;
}

export function readJson(payload: Buffer): unknown {
  try {
    return JSON.parse(payload.toString('utf8'));
  } catch {
    return undefined;
  }
}
