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
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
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
  ) {}

  /** Those that can be given out first, then the earliest deposit. */
  async list({
    actor,
    pagination: { page, limit },
  }: RingToMakeListRequest): Promise<PaginatedGrpcResult<RingToMake>> {
    requireUserActor(parseVerifiedActor(actor));
    const rings = await this.waitingRings();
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
    const loads = await this.queries.loads(
      await this.staff.activeUserIds('JEWELER'),
    );
    const open = (load: (typeof loads)[number]) =>
      load.assigned + load.inProgress + load.pendingQc;
    return {
      items: loads.sort(
        (a, b) =>
          open(a) - open(b) || a.fullName.localeCompare(b.fullName, 'vi'),
      ),
    };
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
