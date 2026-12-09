/** One FCM message. Only the title/body and navigation ids leave the service (plan section 7). */
export interface PushMessage {
  readonly token: string;
  readonly title: string;
  readonly body: string;
  /** notificationId, type, and referenceType / referenceId when set. String values only. */
  readonly data: Readonly<Record<string, string>>;
}

/**
 * TOKEN_INVALID: the token will never work again (deactivate the device, no retry).
 * TRANSIENT: provider or network trouble (retry with backoff).
 * PERMANENT: anything else that a retry cannot fix (credentials, project mismatch).
 */
export type PushFailureKind = 'TOKEN_INVALID' | 'TRANSIENT' | 'PERMANENT';

/** Thrown by a push adapter. `code` is a short provider code, never token or content. */
export class PushSendError extends Error {
  constructor(
    readonly kind: PushFailureKind,
    readonly code: string,
  ) {
    super(code);
    this.name = 'PushSendError';
  }
}

export interface PushSenderPort {
  /** False when push is off (PUSH_ENABLED=false or no service account file). */
  readonly configured: boolean;
  /** Returns the provider message id. Throws PushSendError. */
  send(message: PushMessage): Promise<{ readonly messageId: string }>;
}

export const NOTIFICATION_PUSH_SENDER_PORT = Symbol(
  'NOTIFICATION_PUSH_SENDER_PORT',
);

/** Producer of the `platform-push` queue (same contract as the email queue port). */
export const NOTIFICATION_PUSH_QUEUE_PORT = Symbol(
  'NOTIFICATION_PUSH_QUEUE_PORT',
);
