import { Inject, Injectable } from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import type {
  JewelerListRequest,
  JewelerListResponse,
  PaginatedGrpcResult,
  ProductionCounts,
  ProductionCountsRequest,
  RingToMake,
  RingToMakeListRequest,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import {
  completionRules,
  orderedPresetDay,
  type CompletionRules,
} from '../../../shared/ring-production/preset-completion';
import { vietnamDate } from '../../../shared/vietnam-day';
import { toMadeRing } from '../../shared/application/work-order-view';
import { ringBlocks } from '../../shared/domain/ring-blocks';
import {
  PRODUCTION_QUERIES,
  type ProductionQueries,
  type WaitingRing,
} from './work-order.repository';

/** What a Manager looks at before giving out work. The Gateway has checked `production.assign`. */
@Injectable()
export class RingsToMakeUseCases {
  constructor(
    @Inject(PRODUCTION_QUERIES) private readonly queries: ProductionQueries,
    private readonly staff: StaffDirectory,
    private readonly settings: PlatformSettings,
  ) {}

  /** Those that can be given out first, then the earliest deposit. Each with whom and until when. */
  async list({
    actor,
    pagination: { page, limit },
  }: RingToMakeListRequest): Promise<PaginatedGrpcResult<RingToMake>> {
    requireUserActor(parseVerifiedActor(actor));
    const waiting = await this.queries.waitingRings();
    const suggest = await this.suggestions(waiting);
    const rings = waiting.map((ring) => ({
      ...toRingToMake(ring),
      ...suggest(ring),
    }));
    const sorted = [
      ...rings.filter(({ ready }) => ready),
      ...rings.filter(({ ready }) => !ready),
    ];
    const { skip, take } = getPaginationOffset(page, limit);
    return {
      data: sorted.slice(skip, skip + take),
      pagination: {
        page,
        limit,
        total: rings.length,
        totalPages: computeTotalPages(rings.length, limit),
      },
    };
  }

  /** Who has the least to do comes first. */
  async jewelers({ actor }: JewelerListRequest): Promise<JewelerListResponse> {
    requireUserActor(parseVerifiedActor(actor));
    return { items: await this.loads() };
  }

  async counts({ actor }: ProductionCountsRequest): Promise<ProductionCounts> {
    requireUserActor(parseVerifiedActor(actor));
    const [rings, work] = await Promise.all([
      this.waitingRings(),
      this.queries.counts(vietnamDate(new Date())),
    ]);
    const readyToAssign = rings.filter(({ ready }) => ready).length;
    return { readyToAssign, blocked: rings.length - readyToAssign, ...work };
  }

  private async waitingRings(): Promise<RingToMake[]> {
    return (await this.queries.waitingRings()).map(toRingToMake);
  }

  private async loads() {
    const loads = await this.queries.loads(
      await this.staff.activeUserIds('JEWELER'),
    );
    const open = (load: (typeof loads)[number]) =>
      load.assigned + load.inProgress + load.pendingQc;
    return loads.sort(
      (a, b) => open(a) - open(b) || a.fullName.localeCompare(b.fullName, 'vi'),
    );
  }

  /** The list is there without them too, when IAM or the settings do not answer. */
  private async suggestions(rings: readonly WaitingRing[]) {
    if (rings.length === 0) return () => ({});
    const [jewelers, rules] = await Promise.all([
      this.loads().catch(() => []),
      completionRules(this.settings).catch(() => undefined),
    ]);
    const today = vietnamDate(new Date());
    return (ring: WaitingRing) => ({
      suggestedJewelerUserId: (
        jewelers.find(({ userId }) => userId === ring.reviewerId) ??
        jewelers.at(0)
      )?.userId,
      suggestedDueDate: suggestedDay(ring, rules, today),
    });
  }
}

/** The day the customer knows, unless it is over: then a Manager says a new one. */
function suggestedDay(
  { quotedDate, isRework, design, engravings, depositPaidAt }: WaitingRing,
  rules: CompletionRules | undefined,
  today: string,
): string | undefined {
  if (isRework) return undefined;
  const day =
    quotedDate ??
    (rules && design.designType === 'PRESET'
      ? orderedPresetDay(engravings, depositPaidAt, rules)
      : undefined);
  return day && day >= today ? day : undefined;
}

function toRingToMake(ring: WaitingRing): RingToMake {
  const blocks = ringBlocks(ring);
  return {
    ringItemId: ring.id,
    itemNo: ring.itemNo,
    orderId: ring.orderId,
    orderCode: ring.orderCode,
    depositPaidAt: ring.depositPaidAt.toISOString(),
    ring: toMadeRing(ring.design),
    promisedDate: ring.quotedDate,
    isRework: ring.isRework,
    reworkNote: ring.reworkNote,
    ready: blocks.length === 0,
    blocks,
  };
}
