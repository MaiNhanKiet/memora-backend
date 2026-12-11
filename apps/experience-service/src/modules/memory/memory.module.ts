import { Module } from '@nestjs/common';
import { MemoryArScanModule } from './ar-scan/memory-ar-scan.module';
import { MemoryCardsModule } from './cards/memory-cards.module';
import { MemoryContentsModule } from './contents/memory-contents.module';
import { MemoryDataSubjectModule } from './data-subject/memory-data-subject.module';
import { MemoryGrantsModule } from './grants/memory-grants.module';
import { MemoryTemplatesModule } from './templates/memory-templates.module';

@Module({
  imports: [
    MemoryArScanModule,
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryGrantsModule,
    MemoryDataSubjectModule,
    MemoryTemplatesModule,
  ],
  exports: [
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryGrantsModule,
    MemoryDataSubjectModule,
    MemoryTemplatesModule,
  ],
})
export class MemoryModule {}
