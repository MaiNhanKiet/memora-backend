import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { overdueBefore } from '../domain/quote-deadline';
import { OVERDUE_QUOTES, type OverdueQuotes } from './overdue-quotes.port';
import { QuoteNotices } from './quote-notices';
import { responseRules } from './response-rules';

/** Tells the staff once for each wait of a customer that is too long. The request stays open. */
@Injectable()
export class TellOverdueQuotesUseCase {
  private readonly logger = new Logger(TellOverdueQuotesUseCase.name);

  constructor(
    @Inject(OVERDUE_QUOTES) private readonly requests: OverdueQuotes,
    private readonly settings: PlatformSettings,
    private readonly notices: QuoteNotices,
  ) {}

  /** Safe at any time and in several processes at once. */
  async run(now: Date): Promise<void> {
    const before = overdueBefore(now, await responseRules(this.settings));
    for (const id of await this.requests.find(before)) {
      // One that fails does not hold up the others.
      try {
        const request = await this.requests.mark(id, before);
        if (request) this.notices.overdue(request);
      } catch (error: unknown) {
        this.logger.warn(`Late request ${id} was not told (${codeOf(error)})`);
      }
    }
  }
}
