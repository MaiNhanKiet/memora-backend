import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import {
  SECURITY_AUDIT_PUBLISHER,
  type SecurityAuditPublisher,
} from '../../application/auth/security-audit.publisher';
import {
  BullMqSecurityAuditPublisher,
  UnconfiguredSecurityAuditPublisher,
} from './bullmq-security-audit.publisher';

/** Queue Redis producer of security events (plan platform-audit B4); optional at boot. */
@Module({
  providers: [
    {
      provide: SECURITY_AUDIT_PUBLISHER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): SecurityAuditPublisher => {
        const queueRedis = config.get<QueueRedisEnv>('iam.queueRedis');
        if (queueRedis === undefined) {
          new Logger('SecurityAudit').warn(
            'QUEUE_REDIS_* is not set: security audit events are not recorded',
          );
          return new UnconfiguredSecurityAuditPublisher();
        }
        return new BullMqSecurityAuditPublisher(queueRedis);
      },
    },
  ],
  exports: [SECURITY_AUDIT_PUBLISHER],
})
export class SecurityAuditQueueModule {}
