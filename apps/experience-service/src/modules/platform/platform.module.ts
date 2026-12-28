import { Module } from '@nestjs/common';
import { AssetsModule } from './assets/assets.module';
import { AuditModule } from './audit/audit.module';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SettingsModule } from './settings/settings.module';

@Module({
  imports: [
    AssetsModule,
    AuditModule,
    ConsultationModule,
    KnowledgeModule,
    NotificationsModule,
    SettingsModule,
  ],
})
export class PlatformModule {}
