import { Module } from '@nestjs/common';
import { MemoryCardsModule } from './cards/memory-cards.module';
import { RingMemoriesModule } from './ring-memories/ring-memories.module';
import { MemorySharingModule } from './sharing/memory-sharing.module';
import { MemoryTemplatesModule } from './templates/memory-templates.module';

@Module({
  imports: [
    RingMemoriesModule,
    MemoryCardsModule,
    MemorySharingModule,
    MemoryTemplatesModule,
  ],
})
export class MemoryModule {}
