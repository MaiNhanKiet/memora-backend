export const CAPTURE_CONFIG = Symbol('CAPTURE_CONFIG');

/** From OPERATIONS_CAPTURE_* and PERSONALIZATION_CONSENT_POLICY_VERSION. */
export interface CaptureConfig {
  readonly sessionMs: number;
  /** From this score of the device on, a print is worth keeping. */
  readonly qualityThreshold: number;
  /** Every registered device, in the order of the setting. */
  readonly devices: readonly {
    readonly deviceCode: string;
    readonly label: string;
  }[];
  /** The version of the consent policy in force. */
  readonly consentVersion: string;
}
