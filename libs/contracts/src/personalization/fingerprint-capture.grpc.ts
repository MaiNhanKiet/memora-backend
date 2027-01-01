// States and limits of fingerprint capture, used by print-capture.proto.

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

/** Threshold suggestion only; the capture staff decides. */
export const CAPTURE_SUGGESTIONS = ['PASS', 'LOW_QUALITY'] as const;
export type CaptureSuggestion = (typeof CAPTURE_SUGGESTIONS)[number];

/** PERSO-044..046: USB fallback, the staff browser bridges the device. */
export const CAPTURE_DEVICE_MESSAGE_KINDS = ['commands', 'results'] as const;
export type CaptureDeviceMessageKind =
  (typeof CAPTURE_DEVICE_MESSAGE_KINDS)[number];

/** Longest long-poll wait of PullDeviceMessages, in seconds. */
export const CAPTURE_DEVICE_PULL_MAX_WAIT_SECONDS = 25;
/** Most messages returned by one PullDeviceMessages call. */
export const CAPTURE_DEVICE_PULL_MAX_LIMIT = 50;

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
