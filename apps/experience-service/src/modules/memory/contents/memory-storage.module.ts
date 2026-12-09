import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from './application/memory-storage.port';
import { MemoryStorageAdapter } from './infrastructure/memory-storage.adapter';
import { UnconfiguredMemoryStorageAdapter } from './infrastructure/unconfigured-memory-storage.adapter';

/**
 * Memory media object storage (presigned upload/read links, head and delete). Its own module so
 * card, template and content features can share it without importing each other.
 */
@Module({
  providers: [
    {
      provide: MEMORY_STORAGE_PORT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): MemoryStoragePort => {
        const logger = new Logger(MemoryStorageModule.name);
        const endpoint = configService.get<string>(
          'experience.storage.endpoint',
        );
        const publicEndpoint = configService.get<string>(
          'experience.storage.publicEndpoint',
        );
        const region = configService.get<string>('experience.storage.region');
        const bucket = configService.get<string>('experience.storage.bucket');
        const accessKeyId = configService.get<string>(
          'experience.storage.accessKeyId',
        );
        const secretAccessKey = configService.get<string>(
          'experience.storage.secretAccessKey',
        );

        if (
          !endpoint ||
          !region ||
          !bucket ||
          !accessKeyId ||
          !secretAccessKey
        ) {
          logger.warn(
            'Memory object storage is not configured; binding UnconfiguredMemoryStorageAdapter',
          );
          return new UnconfiguredMemoryStorageAdapter();
        }

        return new MemoryStorageAdapter({
          endpoint,
          publicEndpoint: publicEndpoint || endpoint,
          region,
          bucket,
          accessKeyId,
          secretAccessKey,
        });
      },
    },
  ],
  exports: [MEMORY_STORAGE_PORT],
})
export class MemoryStorageModule {}
