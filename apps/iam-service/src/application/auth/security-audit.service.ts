import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { getClientIp } from '@app/logger';
import { toPlatformAuditJob, type SecurityAuditInput } from './security-audit';
import {
  SECURITY_AUDIT_PUBLISHER,
  type SecurityAuditPublisher,
} from './security-audit.publisher';

/**
 * Sends IAM events to `platform.audit_events` through the `platform-audit` queue. Call it after
 * the change is committed (never inside a transaction): it only hands the event to the queue
 * producer, never throws and never waits for Redis.
 */
@Injectable()
export class SecurityAuditService {
  private readonly logger = new Logger(SecurityAuditService.name);

  constructor(
    @Inject(SECURITY_AUDIT_PUBLISHER)
    private readonly publisher: SecurityAuditPublisher,
  ) {}

  record(input: SecurityAuditInput): void {
    try {
      this.publisher.publish(
        toPlatformAuditJob(input, {
          auditId: randomUUID(),
          occurredAt: new Date(),
          ipAddress: getClientIp(),
        }),
      );
    } catch (error: unknown) {
      this.logger.error(
        `Security audit event not sent action=${input.action} error=${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}
