import { Module } from '@nestjs/common';
import { MemoryArScanModule } from './ar-scan/memory-ar-scan.module';
import { MemoryCardsModule } from './cards/memory-cards.module';
import { MemoryContentsModule } from './contents/memory-contents.module';
import { MemoryGrantsModule } from './grants/memory-grants.module';
import { MemoryTemplatesModule } from './templates/memory-templates.module';

@Module({
  imports: [
    MemoryArScanModule,
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryGrantsModule,
    MemoryTemplatesModule,
  ],
  exports: [
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryGrantsModule,
    MemoryTemplatesModule,
  ],
})
export class MemoryModule {}
