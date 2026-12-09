import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EXPERIENCE_OBJECT_STORE,
  type ExperienceObjectStorePort,
} from '../../../shared/experience-object-store/experience-object-store.port';
import { DATA_EXPORT_EXPIRY_BATCH } from '../data-rights.constants';
import {
  DATA_RIGHTS_REPOSITORY,
  type DataRightsRepository,
} from './data-rights.repository';

/**
 * DATA-01 (WP-C3): deletes each export archive once its 7 days are over (the emailed link has
 * expired too) and records it in the request history. Deleting a missing object is not an
 * error, so a failed run is simply repeated by the next tick.
 */
@Injectable()
export class DeleteExpiredExportsUseCase {
  private readonly logger = new Logger(DeleteExpiredExportsUseCase.name);

  constructor(
    @Inject(DATA_RIGHTS_REPOSITORY)
    private readonly repository: DataRightsRepository,
    @Inject(EXPERIENCE_OBJECT_STORE)
    private readonly store: ExperienceObjectStorePort,
  ) {}

  async run(now: Date): Promise<{ due: number; deleted: number }> {
    if (!this.store.available) return { due: 0, deleted: 0 };
    const due = await this.repository.findExpiredArchives(
      now,
      DATA_EXPORT_EXPIRY_BATCH,
    );
    let deleted = 0;
    for (const { caseId, objectKey } of due) {
      try {
        await this.store.deleteObject(objectKey);
        await this.repository.markArchiveDeleted(caseId, objectKey, now);
        deleted += 1;
      } catch (error: unknown) {
        this.logger.warn(
          `Export archive of ${caseId} not deleted yet: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }
    return { due: due.length, deleted };
  }
}
