import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { SettingsModule } from '../../platform/settings/settings.module';
import { MemorySharedModule } from '../shared/memory-shared.module';
import { RingScan } from './application/ring-scan';
import { SharedMemories } from './application/shared-memories';
import { SHARING_STORE } from './application/sharing-store.port';
import { RedisSharingStore } from './infrastructure/redis-sharing.store';
import { SharedMemoryGrpcController } from './presentation/shared-memory.grpc.controller';

/** The memories for people who have the link or the ring, and the PIN. */
@Module({
  imports: [MemorySharedModule, SettingsModule],
  controllers: [SharedMemoryGrpcController],
  providers: [
    SharedMemories,
    RingScan,
    {
      provide: SHARING_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new RedisSharingStore(
          config.get<QueueRedisEnv>('experience.knowledgeQueue'),
        ),
    },
  ],
})
export class MemorySharingModule {}
