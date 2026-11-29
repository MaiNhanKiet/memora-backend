import { Module } from '@nestjs/common';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeModule } from './knowledge/knowledge.module';

@Module({
  imports: [KnowledgeModule, ConsultationModule],
  exports: [ConsultationModule],
})
export class PlatformModule {}
