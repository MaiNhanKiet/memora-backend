import type { PlatformAuditJob } from '@app/contracts';

/** Sends IAM security events to the shared platform audit (`platform-audit` queue, plan B4). */
export interface SecurityAuditPublisher {
  /** Fire and forget: never throws and never delays the auth flow. */
  publish(job: PlatformAuditJob): void;
}

export const SECURITY_AUDIT_PUBLISHER = Symbol('SECURITY_AUDIT_PUBLISHER');
