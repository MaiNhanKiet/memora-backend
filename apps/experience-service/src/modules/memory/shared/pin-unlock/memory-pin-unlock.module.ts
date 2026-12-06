import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { MemoryCardsModule } from '../../cards/memory-cards.module';
import {
  MEMORY_UNLOCK_STORE,
  MemoryPinUnlock,
} from './application/memory-pin-unlock.service';
import { RedisMemoryUnlockStore } from './infrastructure/redis-memory-unlock.store';

@Module({
  imports: [MemoryCardsModule],
  providers: [
    {
      provide: MEMORY_UNLOCK_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new RedisMemoryUnlockStore(
          config.get<QueueRedisEnv>('experience.knowledgeQueue'),
        ),
    },
    MemoryPinUnlock,
  ],
  exports: [MemoryPinUnlock],
})
export class MemoryPinUnlockModule {}
