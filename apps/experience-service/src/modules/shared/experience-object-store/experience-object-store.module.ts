import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EXPERIENCE_OBJECT_STORE,
  type ExperienceObjectStorePort,
} from './experience-object-store.port';
import {
  S3ExperienceObjectStoreAdapter,
  UnconfiguredExperienceObjectStore,
} from './infrastructure/s3-experience-object-store.adapter';

/**
 * DATA-01 (WP-C3): server-side access to the Experience bucket, shared by the memory data-subject
 * port (read, list and delete memory media) and the data-rights export (archive upload and link).
 * Uses the same EXPERIENCE_OBJECT_STORAGE_* settings as the memory media adapter.
 */
@Module({
  providers: [
    {
      provide: EXPERIENCE_OBJECT_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ExperienceObjectStorePort => {
        const endpoint = config.get<string>('experience.storage.endpoint');
        const region = config.get<string>('experience.storage.region');
        const bucket = config.get<string>('experience.storage.bucket');
        const accessKeyId = config.get<string>(
          'experience.storage.accessKeyId',
        );
        const secretAccessKey = config.get<string>(
          'experience.storage.secretAccessKey',
        );
        if (
          !endpoint ||
          !region ||
          !bucket ||
          !accessKeyId ||
          !secretAccessKey
        ) {
          new Logger('ExperienceObjectStore').warn(
            'EXPERIENCE_OBJECT_STORAGE_* is not fully set: data-rights execution steps that touch files will fail',
          );
          return new UnconfiguredExperienceObjectStore();
        }
        const publicEndpoint = config.get<string>(
          'experience.storage.publicEndpoint',
        );
        return new S3ExperienceObjectStoreAdapter({
          endpoint,
          ...(publicEndpoint ? { publicEndpoint } : {}),
          region,
          bucket,
          accessKeyId,
          secretAccessKey,
        });
      },
    },
  ],
  exports: [EXPERIENCE_OBJECT_STORE],
})
export class ExperienceObjectStoreModule {}
