import { Inject, Injectable, Logger } from '@nestjs/common';
import { WORK_ORDER_REASONS } from '@app/contracts';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import type { WorkshopStaff } from '../../../shared/ring-production/choose-jeweler';
import {
  completionRules,
  type CompletionRules,
} from '../../../shared/ring-production/preset-completion';
import { ProductionNotices } from '../../shared/application/production-notices';
import {
  PRODUCTION_QUERIES,
  WORK_ORDER_REPOSITORY,
  type ProductionQueries,
  type ReadyRing,
  type WorkOrderRepository,
} from './work-order.repository';

/**
 * Gives every new ring that has all it needs to a Jeweler, whatever came last: the deposit, the confirmed
 * engraving, a delivery of stones or the blank from the workshop. A ring that is made again is left to a
 * Manager, and so is everything while `auto_assign_work` is off.
 */
@Injectable()
export class AssignNewRingsUseCase {
  private readonly logger = new Logger(AssignNewRingsUseCase.name);

  constructor(
    @Inject(PRODUCTION_QUERIES) private readonly queries: ProductionQueries,
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    private readonly staff: StaffDirectory,
    private readonly settings: PlatformSettings,
    private readonly notices: ProductionNotices,
  ) {}

  /** Safe at any time and in several processes at once. */
  async run(clock = () => new Date()): Promise<void> {
    const rings = await this.queries.newReadyRings();
    if (rings.length === 0) return;
    if (!(await this.settings.get('auto_assign_work'))) return;
    // When IAM or the settings do not answer, the next run tries again.
    const [jewelerIds, managerIds, rules] = await Promise.all([
      this.staff.activeUserIds('JEWELER'),
      this.staff.activeUserIds('MANAGER'),
      completionRules(this.settings),
    ]);
    for (const ring of rings) {
      await this.assign(ring, { jewelerIds, managerIds }, rules, clock());
    }
  }

  /** One that fails does not hold up the others. */
  private async assign(
    ring: ReadyRing,
    staff: WorkshopStaff,
    rules: CompletionRules,
    now: Date,
  ): Promise<void> {
    try {
      const { ringItemId } = ring;
      const work = await this.workOrders.assignAlone({
        ringItemId,
        staff,
        rules,
        now,
      });
      this.notices.assigned(work, now);
    } catch (error: unknown) {
      if (!(error instanceof Refusal)) {
        this.logger.warn(
          `Ring ${ring.ringItemId} was not given out (${codeOf(error)})`,
        );
      } else if (error.code === WORK_ORDER_REASONS.JEWELER_NOT_AVAILABLE) {
        // Asked again on every run, told once per ring.
        this.notices.waitsForJeweler(ring);
      }
      // Any other refusal: something changed since the list was read.
    }
  }
}
