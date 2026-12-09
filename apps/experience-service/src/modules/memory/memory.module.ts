import { Module } from '@nestjs/common';
import { MemoryCardsModule } from './cards/memory-cards.module';
import { MemoryContentsModule } from './contents/memory-contents.module';
import { MemoryDataSubjectModule } from './data-subject/memory-data-subject.module';
import { MemoryGrantsModule } from './grants/memory-grants.module';

@Module({
  imports: [
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryGrantsModule,
    MemoryDataSubjectModule,
  ],
  exports: [
    MemoryCardsModule,
    MemoryContentsModule,
    MemoryGrantsModule,
    MemoryDataSubjectModule,
  ],
})
export class MemoryModule {}
