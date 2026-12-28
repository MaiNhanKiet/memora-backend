import type { CaptureSession } from '../domain/capture-session';

export const CAPTURE_SESSIONS = Symbol('CAPTURE_SESSIONS');

export type OpenOutcome =
  | { readonly kind: 'OPENED' }
  /** The request id was used before, by the session that is given. */
  | { readonly kind: 'REPEATED'; readonly session: CaptureSession }
  /** The device or the order has an open session. */
  | { readonly kind: 'BUSY' };

/**
 * The sessions of all instances. A finished one can be read for a day. 503 while the store is away.
 * A session that is not there (any more) is refused with SESSION_NOT_FOUND.
 */
export interface CaptureSessions {
  open(session: CaptureSession): Promise<OpenOutcome>;
  find(sessionId: string): Promise<CaptureSession | undefined>;
  /** By the request that opened it. */
  findByRequest(requestId: string): Promise<CaptureSession | undefined>;
  /** The open ones. */
  ofDevices(deviceCodes: readonly string[]): Promise<CaptureSession[]>;
  ofOrder(orderId: string): Promise<CaptureSession | undefined>;
  /**
   * Replaces a session with what `step` makes of it. When somebody else was faster, `step` runs
   * again with the newer state; it must do nothing else. Undefined leaves the session as it is.
   */
  change(
    sessionId: string,
    step: (session: CaptureSession) => CaptureSession | undefined,
  ): Promise<{
    readonly before: CaptureSession;
    readonly after: CaptureSession;
  }>;
  /** The image of an attempt of this session: it is not lost meanwhile. */
  keepImage(assetId: string, session: CaptureSession): Promise<void>;
  /** Those that no session needs any more. */
  lostImages(assetIds: readonly string[]): Promise<string[]>;
}
