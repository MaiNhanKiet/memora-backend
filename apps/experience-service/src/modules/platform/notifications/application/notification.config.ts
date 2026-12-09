export interface NotificationConfig {
  /** EXPERIENCE_NOTIFICATION_WEB_BASE_URL without a trailing slash. */
  readonly webBaseUrl: string | undefined;
  /**
   * PUSH_ENABLED with a readable FIREBASE_SERVICE_ACCOUNT_FILE and QUEUE_REDIS_*: inbox
   * notifications get one PUSH delivery per active device of the recipient. False otherwise.
   */
  readonly pushEnabled: boolean;
}

export const NOTIFICATION_CONFIG = Symbol('NOTIFICATION_CONFIG');
