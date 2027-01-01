import { Module } from '@nestjs/common';
import { AUDIT_REPOSITORY } from './application/audit.repository';
import { ListAuditLogsUseCase } from './application/audit.use-cases';
import { StoreAuditEventUseCase } from './application/store-audit-event.use-case';
import { PlatformAuditWorker } from './infrastructure/platform-audit.worker';
import { PrismaAuditRepository } from './infrastructure/prisma-audit.repository';
import { AuditGrpcController } from './presentation/audit.grpc.controller';

/** `platform.audit_events`: the list, and the worker that stores events of other services. */
@Module({
  controllers: [AuditGrpcController],
  providers: [
    { provide: AUDIT_REPOSITORY, useClass: PrismaAuditRepository },
    ListAuditLogsUseCase,
    StoreAuditEventUseCase,
    PlatformAuditWorker,
  ],
})
export class AuditModule {}
