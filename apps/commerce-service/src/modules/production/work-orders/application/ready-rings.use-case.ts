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
import type { RingsChange } from '../../../shared/ring-readiness/ready-rings';
import { ProductionNotices } from '../../shared/application/production-notices';
import {
  PRODUCTION_QUERIES,
  WORK_ORDER_REPOSITORY,
  type ProductionQueries,
  type ReadyRing,
  type WorkOrderRepository,
} from './work-order.repository';

interface Workshop {
  readonly staff: WorkshopStaff;
  readonly rules: CompletionRules;
}

/**
 * New rings that have all they need. The last step was one of the customer: they go to a Jeweler at once.
 * It was the stock or the workshop: a Manager is told and gives them out, as with everything that could not
 * be given out here.
 */
@Injectable()
export class ReadyRingsUseCase {
  private readonly logger = new Logger(ReadyRingsUseCase.name);

  constructor(
    @Inject(PRODUCTION_QUERIES) private readonly queries: ProductionQueries,
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    private readonly staff: StaffDirectory,
    private readonly settings: PlatformSettings,
    private readonly notices: ProductionNotices,
  ) {}

  /** Safe to call again: a ring has one open work order, and each Manager is told once per ring. */
  async handle(change: RingsChange, clock = () => new Date()): Promise<void> {
    const isOfCustomer = change.kind === 'CUSTOMER_DONE';
    const rings = await this.queries.newReadyRings(
      isOfCustomer ? change : undefined,
    );
    if (rings.length === 0) return;
    const workshop = isOfCustomer ? await this.readWorkshop() : undefined;
    for (const ring of rings) {
      if (!workshop || !(await this.assign(ring, workshop, clock()))) {
        this.notices.waitsForJeweler(ring);
      }
    }
  }

  /** Undefined: a Manager gives them out. */
  private async readWorkshop(): Promise<Workshop | undefined> {
    try {
      if (!(await this.settings.get('auto_assign_work'))) return undefined;
      const [jewelerIds, managerIds, rules] = await Promise.all([
        this.staff.activeUserIds('JEWELER'),
        this.staff.activeUserIds('MANAGER'),
        completionRules(this.settings),
      ]);
      return { staff: { jewelerIds, managerIds }, rules };
    } catch (error: unknown) {
      this.logger.warn(`Ready rings wait for a Manager (${codeOf(error)})`);
      return undefined;
    }
  }

  /** False: a Manager has to do it. One that fails does not hold up the others. */
  private async assign(
    ring: ReadyRing,
    { staff, rules }: Workshop,
    now: Date,
  ): Promise<boolean> {
    try {
      const { ringItemId } = ring;
      const work = await this.workOrders.assignAlone({
        ringItemId,
        staff,
        rules,
        now,
      });
      this.notices.assigned(work, now);
      return true;
    } catch (error: unknown) {
      if (error instanceof Refusal) {
        // Any other refusal: something changed since it was read.
        return error.code !== WORK_ORDER_REASONS.JEWELER_NOT_AVAILABLE;
      }
      this.logger.warn(
        `Ring ${ring.ringItemId} was not given out (${codeOf(error)})`,
      );
      return false;
    }
  }
}
