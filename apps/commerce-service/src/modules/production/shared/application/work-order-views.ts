import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  WORK_ORDER_REASONS,
  WORK_ORDER_STATES,
  type GrpcPaginationRequest,
  type PaginatedGrpcResult,
  type WorkOrderDetail,
  type WorkOrderState,
  type WorkOrderSummary,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { EvidenceFiles } from '../../../shared/experience-grpc/evidence-files';
import { Refusal } from '../../../shared/refusal';
import type { StoredWorkOrder } from '../domain/stored-work-order';
import { requireWorkOrderId } from './work-order-input';
import {
  WORK_ORDER_READER,
  type WorkOrderFilter,
  type WorkOrderReader,
} from './work-order-reader.port';
import { toWorkOrderDetail, toWorkOrderSummary } from './work-order-view';

/** Finds work orders and shows them, the same way after every action. */
@Injectable()
export class WorkOrderViews {
  constructor(
    @Inject(WORK_ORDER_READER) private readonly workOrders: WorkOrderReader,
    private readonly files: AssetFiles,
    private readonly photos: EvidenceFiles,
  ) {}

  /** `jewelerUserId`: the work of another Jeweler is not found. */
  async require(id: string, jewelerUserId?: string): Promise<StoredWorkOrder> {
    const work = await this.workOrders.find(
      requireWorkOrderId(id),
      jewelerUserId,
    );
    if (!work) throw new Refusal(WORK_ORDER_REASONS.NOT_FOUND);
    return work;
  }

  async staffDetail(id: string): Promise<WorkOrderDetail> {
    return this.show(await this.require(id), true);
  }

  async jewelerDetail(
    id: string,
    jewelerUserId: string,
  ): Promise<WorkOrderDetail> {
    return this.show(await this.require(id, jewelerUserId), false);
  }

  async page(
    filter: WorkOrderFilter,
    { page, limit }: GrpcPaginationRequest,
    isStaff: boolean,
  ): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    const { items, total } = await this.workOrders.list(
      filter,
      getPaginationOffset(page, limit),
    );
    const now = new Date();
    return {
      data: items.map((work) => toWorkOrderSummary(work, { now, isStaff })),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  private async show(
    work: StoredWorkOrder,
    isStaff: boolean,
  ): Promise<WorkOrderDetail> {
    const links = new AssetLinks();
    const shown = toWorkOrderDetail(work, { links, now: new Date(), isStaff });
    // A photo has no shared link: with one among the models none of them would get its link.
    const [pictures] = await Promise.all([
      Promise.all(
        work.pictures.map(async (picture) => {
          const url = await this.photos.link(picture);
          return { assetId: picture.assetId, ...(url && { url }) };
        }),
      ),
      this.files.attachPrivateUrls(links.all),
    ]);
    return { ...shown, pictures };
  }
}

export function readState(
  status: WorkOrderState | undefined,
): WorkOrderState | undefined {
  if (status && !WORK_ORDER_STATES.includes(status)) {
    throw new BadRequestException('Invalid filter');
  }
  return status || undefined;
}
