import { accessSync, constants as fsConstants } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Logger, type OnModuleDestroy } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { cert, deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import type { QueueRedisEnv } from '@app/config';
import {
  PushSendError,
  type PushMessage,
  type PushSenderPort,
} from '../application/notification-push.port';

const FIREBASE_APP_NAME = 'memora-push';

/** FCM says the token will never work again: deactivate the device (plan section 7). */
const TOKEN_ERRORS: ReadonlySet<string> = new Set([
  'registration-token-not-registered',
  'invalid-registration-token',
  // Our message is fixed and valid, so INVALID_ARGUMENT from FCM points at the token.
  'invalid-argument',
]);

/** Provider or network trouble: retry with backoff. */
const TRANSIENT_ERRORS: ReadonlySet<string> = new Set([
  'server-unavailable',
  'unavailable',
  'internal-error',
  'internal',
  'message-rate-exceeded',
  'device-message-rate-exceeded',
  'quota-exceeded',
  'unknown-error',
  'network-error',
  'network-timeout',
]);

/**
 * Maps a firebase-admin error (`code` such as `messaging/registration-token-not-registered`) to a
 * PushSendError. Errors without a code (network) are transient; any other code (credentials,
 * sender mismatch, APNs auth) is permanent. Only the code is kept, never the message.
 */
export function classifyFirebaseMessagingError(error: unknown): PushSendError {
  const raw =
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : undefined;
  if (raw === undefined) {
    return new PushSendError('TRANSIENT', 'no-code');
  }
  const code = raw.replace(/^[a-z-]+\//, '').slice(0, 80);
  if (TOKEN_ERRORS.has(code)) return new PushSendError('TOKEN_INVALID', code);
  if (TRANSIENT_ERRORS.has(code)) return new PushSendError('TRANSIENT', code);
  return new PushSendError('PERMANENT', code);
}

export interface PushSettings {
  readonly enabled: boolean;
  readonly serviceAccountFile: string | undefined;
}

/**
 * Push is on only with PUSH_ENABLED=true, a readable FIREBASE_SERVICE_ACCOUNT_FILE and
 * QUEUE_REDIS_*. Anything missing turns it off with one warning and the service boots normally.
 * The file is only checked for access here; it is read (never logged) on the first send.
 */
export function resolvePushSettings(
  config: ConfigService,
  logger: Pick<Logger, 'warn' | 'log'> = new Logger('Notifications'),
): PushSettings {
  const off: PushSettings = { enabled: false, serviceAccountFile: undefined };
  if (config.get<boolean>('experience.pushEnabled') !== true) {
    return off;
  }
  const file = config.get<string>('experience.firebaseServiceAccountFile');
  if (file === undefined) {
    logger.warn(
      'PUSH_ENABLED is true but FIREBASE_SERVICE_ACCOUNT_FILE is not set: push is off',
    );
    return off;
  }
  if (config.get<QueueRedisEnv>('experience.knowledgeQueue') === undefined) {
    logger.warn(
      'PUSH_ENABLED is true but QUEUE_REDIS_* is not set: push is off',
    );
    return off;
  }
  try {
    accessSync(file, fsConstants.R_OK);
  } catch {
    logger.warn('FIREBASE_SERVICE_ACCOUNT_FILE is not readable: push is off');
    return off;
  }
  logger.log('Push notifications (FCM) are enabled');
  return { enabled: true, serviceAccountFile: file };
}

/**
 * FCM through the Firebase Admin SDK. The app is initialised on the first send, from the service
 * account file (a mounted secret); a credential problem is a permanent send failure.
 */
export class FirebasePushSender implements PushSenderPort, OnModuleDestroy {
  readonly configured = true;
  private readonly logger = new Logger(FirebasePushSender.name);
  private app: App | undefined;
  private messaging: Promise<Messaging> | undefined;

  constructor(private readonly serviceAccountFile: string) {}

  async send(message: PushMessage): Promise<{ readonly messageId: string }> {
    const messaging = await this.getMessaging();
    try {
      const messageId = await messaging.send({
        token: message.token,
        notification: { title: message.title, body: message.body },
        data: { ...message.data },
      });
      return { messageId };
    } catch (error) {
      throw classifyFirebaseMessagingError(error);
    }
  }

  async onModuleDestroy(): Promise<void> {
    const app = this.app;
    this.app = undefined;
    this.messaging = undefined;
    if (app !== undefined) {
      await deleteApp(app);
    }
  }

  private getMessaging(): Promise<Messaging> {
    this.messaging ??= this.initialise().catch((error: unknown) => {
      this.messaging = undefined;
      this.logger.error(
        `Firebase initialisation failed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      throw new PushSendError('PERMANENT', 'credentials-invalid');
    });
    return this.messaging;
  }

  private async initialise(): Promise<Messaging> {
    const parsed: unknown = JSON.parse(
      await readFile(this.serviceAccountFile, 'utf8'),
    );
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new TypeError('Service account file is not a JSON object');
    }
    // cert() accepts the downloaded JSON as is (snake_case keys).
    this.app = initializeApp({ credential: cert(parsed) }, FIREBASE_APP_NAME);
    return getMessaging(this.app);
  }
}

/** PUSH_ENABLED=false or no credentials: Firebase is never loaded into an app, nothing is sent. */
export class DisabledPushSender implements PushSenderPort {
  readonly configured = false;

  send(): Promise<{ readonly messageId: string }> {
    return Promise.reject(new PushSendError('PERMANENT', 'push-disabled'));
  }
}
