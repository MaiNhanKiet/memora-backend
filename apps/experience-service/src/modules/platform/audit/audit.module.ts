import { Module } from '@nestjs/common';
import { AUDIT_RETENTION_POLICY } from './application/audit-retention.port';
import { AUDIT_REPOSITORY } from './application/audit.repository';
import {
  ListAuditLogsUseCase,
  RecordAuditEventUseCase,
} from './application/audit.use-cases';
import { PurgeExpiredAuditLogsUseCase } from './application/purge-expired-audit-logs.use-case';
import { StoreAuditEventUseCase } from './application/store-audit-event.use-case';
import { AuditRetentionScheduler } from './infrastructure/audit-retention.scheduler';
import { ConfiguredAuditRetentionPolicy } from './infrastructure/configured-audit-retention.policy';
import { PlatformAuditWorker } from './infrastructure/platform-audit.worker';
import { PrismaAuditRepository } from './infrastructure/prisma-audit.repository';
import { AuditGrpcController } from './presentation/audit.grpc.controller';
import { SystemConfigurationsModule } from '../configurations/system-configurations.module';

/**
 * Platform audit (plan platform-audit-and-configurations B2-B4): read RPC, the `platform-audit`
 * queue worker (Gateway and IAM events) and the daily retention purge. The retention source is
 * read from the central configuration `AUDIT_LOG_RETENTION_DAYS`.
 */
@Module({
  imports: [SystemConfigurationsModule],
  controllers: [AuditGrpcController],
  providers: [
    { provide: AUDIT_REPOSITORY, useClass: PrismaAuditRepository },
    {
      provide: AUDIT_RETENTION_POLICY,
      useClass: ConfiguredAuditRetentionPolicy,
    },
    ListAuditLogsUseCase,
    RecordAuditEventUseCase,
    StoreAuditEventUseCase,
    PurgeExpiredAuditLogsUseCase,
    PlatformAuditWorker,
    AuditRetentionScheduler,
  ],
  exports: [AUDIT_REPOSITORY, RecordAuditEventUseCase],
})
export class AuditModule {}
