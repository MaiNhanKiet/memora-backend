export interface NotificationConfig {
  /** EXPERIENCE_NOTIFICATION_WEB_BASE_URL without a trailing slash. */
  readonly webBaseUrl: string | undefined;
}

export const NOTIFICATION_CONFIG = Symbol('NOTIFICATION_CONFIG');
