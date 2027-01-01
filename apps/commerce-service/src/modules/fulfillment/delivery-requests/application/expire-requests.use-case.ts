import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import {
  OVERDUE_REQUESTS,
  type OverdueRequests,
} from './overdue-requests.port';
import { RequestNotices } from './request-notices';

/** Nobody waits for an answer that cannot come any more. */
@Injectable()
export class ExpireRequestsUseCase {
  private readonly logger = new Logger(ExpireRequestsUseCase.name);

  constructor(
    @Inject(OVERDUE_REQUESTS) private readonly requests: OverdueRequests,
    private readonly settings: PlatformSettings,
    private readonly notices: RequestNotices,
  ) {}

  /** Safe at any time and in several processes at once. */
  async run(clock = () => new Date()): Promise<void> {
    const [sameDayCutoffTime, cutoffTime] = await Promise.all([
      this.settings.get('delivery_same_day_cutoff_time'),
      this.settings.get('delivery_cutoff_time'),
    ]);
    const times = { sameDayCutoffTime, cutoffTime };
    for (const id of await this.requests.find(times, clock())) {
      // One that cannot be ended now does not hold up the others.
      try {
        const ended = await this.requests.end(id, times, clock);
        if (ended) this.notices.declined(ended.order, ended.request);
      } catch (error: unknown) {
        this.logger.warn(`Request ${id} was not ended (${codeOf(error)})`);
      }
    }
  }
}
