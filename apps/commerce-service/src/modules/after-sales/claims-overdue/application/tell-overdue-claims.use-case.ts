import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { ClaimNotices } from '../../claims-shared/application/claim-notices';
import { OVERDUE_CLAIMS, type OverdueClaims } from './overdue-claims.port';

/** Tells the Manager once for each due time that is over. Nothing is closed (section 3.6). */
@Injectable()
export class TellOverdueClaimsUseCase {
  private readonly logger = new Logger(TellOverdueClaimsUseCase.name);

  constructor(
    @Inject(OVERDUE_CLAIMS) private readonly claims: OverdueClaims,
    private readonly notices: ClaimNotices,
  ) {}

  /** Safe at any time and in several processes at once. */
  async run(clock = () => new Date()): Promise<void> {
    for (const id of await this.claims.find(clock())) {
      // One that fails does not hold up the others.
      try {
        const claim = await this.claims.mark(id, clock);
        if (claim) this.notices.overdue(claim, claim.dueAt);
      } catch (error: unknown) {
        this.logger.warn(`Overdue claim ${id} was not told (${codeOf(error)})`);
      }
    }
  }
}
