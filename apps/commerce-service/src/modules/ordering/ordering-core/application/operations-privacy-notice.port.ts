export const OPERATIONS_PRIVACY_NOTICE = Symbol('OPERATIONS_PRIVACY_NOTICE');

export interface OperationsPrivacyNotice {
  getCurrentVersion(): Promise<string>;
}
