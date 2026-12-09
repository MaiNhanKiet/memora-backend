import { Logger, type OnModuleDestroy } from '@nestjs/common';
import type { QueueRedisEnv } from '@app/config';
import {
  PLATFORM_AUDIT_JOB_NAME,
  PLATFORM_AUDIT_QUEUE,
  platformAuditJobOptions,
  type PlatformAuditJob,
} from '@app/contracts';
import { FailSafeQueueProducer } from '@app/queue';
import type { SecurityAuditPublisher } from '../../application/auth/security-audit.publisher';

/**
 * BullMQ producer of IAM security events (queue Redis, QUEUE_REDIS_*). Lazy, fail-safe
 * connection: Redis down loses the event with an error log; login and admin flows continue.
 */
export class BullMqSecurityAuditPublisher
  implements SecurityAuditPublisher, OnModuleDestroy
{
  private readonly logger = new Logger('SecurityAuditPublisher');

  constructor(
    queueRedis: QueueRedisEnv,
    private readonly producer = new FailSafeQueueProducer(
      PLATFORM_AUDIT_QUEUE,
      queueRedis,
    ),
  ) {}

  publish(job: PlatformAuditJob): void {
    this.producer
      .add(PLATFORM_AUDIT_JOB_NAME, job, platformAuditJobOptions(job.auditId))
      .catch((error: unknown) => {
        this.logger.error(
          `Security audit event lost auditId=${job.auditId} action=${job.action} error=${error instanceof Error ? error.name : 'unknown'}`,
        );
      });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.close();
  }
}

/** QUEUE_REDIS_* not set: events are only logged as dropped (once per action at most). */
export class UnconfiguredSecurityAuditPublisher implements SecurityAuditPublisher {
  private readonly logger = new Logger('SecurityAuditPublisher');
  private readonly warned = new Set<string>();

  publish(job: PlatformAuditJob): void {
    if (this.warned.has(job.action)) return;
    this.warned.add(job.action);
    this.logger.warn(
      `QUEUE_REDIS_* is not set: security audit events (${job.action}) are not recorded`,
    );
  }
}
