import { Module } from '@nestjs/common';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { SharingModule } from './sharing/sharing.module';
import { AuditModule } from './audit/audit.module';
import { NotificationsModule } from './notifications/notifications.module';
import { DataRightsModule } from './data-rights/data-rights.module';
import { SystemConfigurationsModule } from './configurations/system-configurations.module';

@Module({
  imports: [
    KnowledgeModule,
    ConsultationModule,
    SharingModule,
    AuditModule,
    NotificationsModule,
    DataRightsModule,
    SystemConfigurationsModule,
  ],
  exports: [ConsultationModule, SharingModule, AuditModule],
})
export class PlatformModule {}
