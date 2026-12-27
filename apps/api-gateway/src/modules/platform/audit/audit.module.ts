import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  PlatformAuditGrpcClient,
  experiencePlatformAuditGrpcClientOptions,
} from '../clients/platform-audit-grpc.client';
import { AdminAuditController } from './controllers/admin-audit.controller';

/** Reads `platform.audit_events`. The services where an action happens record it, not the Gateway. */
@Module({
  imports: [
    ClientsModule.registerAsync([experiencePlatformAuditGrpcClientOptions()]),
  ],
  controllers: [AdminAuditController],
  providers: [PlatformAuditGrpcClient],
})
export class AuditModule {}
