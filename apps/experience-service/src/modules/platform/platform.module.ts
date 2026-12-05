import { Module } from '@nestjs/common';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { SharingModule } from './sharing/sharing.module';
import { AuditModule } from './audit/audit.module';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    KnowledgeModule,
    ConsultationModule,
    SharingModule,
    AuditModule,
    NotificationsModule,
  ],
  exports: [ConsultationModule, SharingModule, AuditModule],
})
export class PlatformModule {}
