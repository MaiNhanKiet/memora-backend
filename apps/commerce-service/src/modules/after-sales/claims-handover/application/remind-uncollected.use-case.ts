import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { STALE_DAYS } from '../../../shared/reminder-days';
import { ClaimNotices } from '../../claims-shared/application/claim-notices';
import {
  UNCOLLECTED_CLAIMS,
  type UncollectedClaims,
} from './uncollected-claims.port';

/** Rings nobody fetches: the customer is asked again, then the Manager is told. Nothing is closed. */
@Injectable()
export class RemindUncollectedUseCase {
  private readonly logger = new Logger(RemindUncollectedUseCase.name);

  constructor(
    @Inject(UNCOLLECTED_CLAIMS) private readonly claims: UncollectedClaims,
    private readonly notices: ClaimNotices,
  ) {}

  /** Safe at any time and in several processes at once. */
  async run(clock = () => new Date()): Promise<void> {
    for (const id of await this.claims.find(clock())) {
      // One that fails does not hold up the others.
      try {
        const due = await this.claims.mark(id, clock);
        if (!due) continue;
        const { claim, day } = due;
        if (day === STALE_DAYS) this.notices.notCollected(claim);
        else this.notices.remindPickup(claim, day);
      } catch (error: unknown) {
        this.logger.warn(`Claim ${id} was not reminded (${codeOf(error)})`);
      }
    }
  }
}
