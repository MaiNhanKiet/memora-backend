import { Injectable } from '@nestjs/common';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { SweepTimer } from '../../../shared/sweep-timer';

/** Of RING_MEMORIES_MAX rings each. */
const PAGES_A_RUN = 10;

/**
 * Compares every ring that was paid for with its memory and tells Experience what is missing. That repairs
 * messages that were lost and makes the memories of orders from before there were any.
 */
@Injectable()
export class RingMemoriesTimer extends SweepTimer {
  protected readonly everyMs = 60_000;
  private lastId?: string;

  constructor(private readonly memories: RingMemories) {
    super();
  }

  /** Goes on where the last run ended, and begins again after the last ring. */
  async sweep(): Promise<void> {
    if (!this.memories.isConfigured) return;
    for (let page = 0; page < PAGES_A_RUN; page += 1) {
      this.lastId = await this.memories.repair(this.lastId);
      if (!this.lastId) return;
    }
  }
}
