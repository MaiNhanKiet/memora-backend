import { Module } from '@nestjs/common';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { SharingModule } from './sharing/sharing.module';
import { AuditModule } from './audit/audit.module';

@Module({
  imports: [KnowledgeModule, ConsultationModule, SharingModule, AuditModule],
  exports: [ConsultationModule, SharingModule, AuditModule],
})
export class PlatformModule {}
