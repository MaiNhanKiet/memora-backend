import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import { isArtworkDeletionDue } from '../domain/personalization-erasure';
import {
  PERSONALIZATION_DATA_RIGHTS_REPOSITORY,
  type PendingArtworkRetention,
  type PersonalizationDataRightsRepository,
} from './personalization-data-rights.repository';

/** Rows read per page; every pending row is checked on each run. */
export const ARTWORK_RETENTION_PAGE = 100;

export interface ArtworkRetentionSummary {
  readonly checked: number;
  readonly deleted: number;
  readonly failed: number;
}

/**
 * DATA-01: deletes the locked engraving artwork kept by a DELETE_PERSONALIZATION_DATA erasure once
 * the ring was handed over, its 12-month warranty has ended and no claim of the ring is open.
 * Objects first, then the DB references; deleting a missing object is not an error, so a failed
 * run is simply repeated by the next tick. A key shared with another ring still waiting is kept
 * until that ring is due too.
 */
@Injectable()
export class DeleteRetainedArtworkUseCase {
  private readonly logger = new Logger(DeleteRetainedArtworkUseCase.name);

  constructor(
    @Inject(PERSONALIZATION_DATA_RIGHTS_REPOSITORY)
    private readonly repository: PersonalizationDataRightsRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async run(now: Date): Promise<ArtworkRetentionSummary> {
    let checked = 0;
    let deleted = 0;
    let failed = 0;
    let afterId: string | undefined;
    for (;;) {
      const page = await this.repository.findPendingArtwork(
        ARTWORK_RETENTION_PAGE,
        afterId,
      );
      for (const row of page) {
        checked += 1;
        try {
          if (await this.deleteIfDue(row, now)) deleted += 1;
        } catch (cause: unknown) {
          failed += 1;
          this.logger.warn(`Artwork retention failed for erasure ${row.id}`);
          await this.repository.recordArtworkFailure(
            row.id,
            now,
            cause instanceof Error ? cause.message : 'Artwork deletion failed',
          );
        }
      }
      if (page.length < ARTWORK_RETENTION_PAGE) break;
      afterId = page[page.length - 1].id;
    }
    return { checked, deleted, failed };
  }

  private async deleteIfDue(
    row: PendingArtworkRetention,
    now: Date,
  ): Promise<boolean> {
    const state = await this.repository.getArtworkRetentionState(
      row.orderId,
      row.ringItemId,
    );
    if (!isArtworkDeletionDue(state.handedOverAt, state.hasOpenClaim, now))
      return false;
    const shared = await this.repository.findOtherPendingArtworkKeys(row.id);
    const keys = row.artworkKeys.filter((key) => !shared.has(key));
    for (const key of keys) {
      await this.storage.deleteObject(key);
    }
    await this.repository.completeArtworkDeletion(row.id, keys, now);
    return true;
  }
}
