import { Logger, type OnModuleDestroy } from '@nestjs/common';
import type { QueueRedisEnv } from '@app/config';
import {
  PLATFORM_AUDIT_JOB_NAME,
  PLATFORM_AUDIT_QUEUE,
  platformAuditJobOptions,
  type PlatformAuditJob,
} from '@app/contracts';
import { FailSafeQueueProducer } from '@app/queue';

export const PLATFORM_AUDIT_PUBLISHER = Symbol('PLATFORM_AUDIT_PUBLISHER');

/** Sends Gateway audit events to the `platform-audit` queue (plan B2). */
export interface PlatformAuditPublisher {
  /** False when QUEUE_REDIS_* is not set: the interceptor records nothing. */
  readonly enabled: boolean;
  /** Fire and forget: never throws, never delays the request. */
  publish(job: PlatformAuditJob): void;
}

/**
 * BullMQ producer (lazy, fail-safe connection). Redis down loses the event: it is logged with
 * its requestId and auditId and the request is not affected (plan section 6, APPROVED).
 */
export class BullMqPlatformAuditPublisher
  implements PlatformAuditPublisher, OnModuleDestroy
{
  readonly enabled = true;
  private readonly logger = new Logger('PlatformAuditPublisher');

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
          `Audit event lost requestId=${job.requestId ?? 'unknown'} auditId=${job.auditId} error=${error instanceof Error ? error.name : 'unknown'}`,
        );
      });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.close();
  }
}

export class DisabledPlatformAuditPublisher implements PlatformAuditPublisher {
  readonly enabled = false;

  publish(): void {
    // QUEUE_REDIS_* is not set: audit capture is off.
  }
}
