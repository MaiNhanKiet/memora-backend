export const NOTIFICATION_RECIPIENTS = Symbol('NOTIFICATION_RECIPIENTS');

/** Who gets a notice. The answers come from IAM, which owns accounts and roles. */
export interface NotificationRecipients {
  readonly configured: boolean;
  /** Every ACTIVE user of the role. Rejects with an HTTP exception when IAM does not answer. */
  activeUserIdsByRole(roleCode: string): Promise<string[]>;
  /**
   * Where the emails of an ACTIVE user go: a verified address, or what a guest left with an order.
   * Rejects when IAM does not answer.
   */
  emailOf(userId: string): Promise<string | undefined>;
}
