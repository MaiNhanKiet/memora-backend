import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { toPlatformAuditJob, type SecurityAuditAction } from './security-audit';
import {
  SECURITY_AUDIT_PUBLISHER,
  type SecurityAuditPublisher,
} from './security-audit.publisher';

/**
 * Records IAM security events in the shared platform audit (plan platform-audit B4). Call it
 * after the change is committed (never inside a transaction): it only hands the event to the
 * queue producer, never throws and never waits for Redis.
 */
@Injectable()
export class SecurityAuditService {
  private readonly logger = new Logger(SecurityAuditService.name);

  constructor(
    @Inject(SECURITY_AUDIT_PUBLISHER)
    private readonly publisher: SecurityAuditPublisher,
  ) {}

  record(input: {
    userId: string;
    action: SecurityAuditAction;
    metadata?: Readonly<Record<string, string>>;
    /** The Admin (or other user) who performed it, when it is not the user themself. */
    actorUserId?: string;
  }): void {
    try {
      this.publisher.publish(
        toPlatformAuditJob({
          id: randomUUID(),
          userId: input.userId,
          action: input.action,
          outcome: 'success',
          occurredAt: new Date(),
          ...(input.actorUserId === undefined
            ? {}
            : { actorUserId: input.actorUserId }),
          metadata: input.metadata,
        }),
      );
    } catch (error: unknown) {
      this.logger.error(
        `Security audit event not sent action=${input.action} error=${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }
}
