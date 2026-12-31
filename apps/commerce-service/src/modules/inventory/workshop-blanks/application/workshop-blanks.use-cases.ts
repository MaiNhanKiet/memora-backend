import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  WORKSHOP_BLANK_CHECKS,
  WORKSHOP_BLANK_FILTERS,
  WORKSHOP_BLANK_REASONS,
  type PaginatedGrpcResult,
  type VerifiedActor,
  type WorkshopBlank,
  type WorkshopBlankCancelRequest,
  type WorkshopBlankChangeRequest,
  type WorkshopBlankCheckRequest,
  type WorkshopBlankListRequest,
  type WorkshopBlankOrderRequest,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import {
  answerRefusals,
  Refusal,
  type RefusalTexts,
} from '../../../shared/refusal';
import { ReadyRings } from '../../../shared/ring-readiness/ready-rings';
import {
  readChanges,
  readReason,
  readTerms,
  refused,
} from './workshop-blank-input';
import {
  WORKSHOP_BLANK_REPOSITORY,
  type StoredWorkshopBlank,
  type WorkshopBlankRepository,
} from './workshop-blank.repository';

const TEXTS: RefusalTexts = {
  [WORKSHOP_BLANK_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy phôi đặt xưởng này.',
  },
  [WORKSHOP_BLANK_REASONS.PART_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy phần này của nhẫn.',
  },
  [WORKSHOP_BLANK_REASONS.NOT_FROM_WORKSHOP]: {
    status: HttpStatus.CONFLICT,
    message: 'Nhẫn này dùng phôi có sẵn trong kho, không đặt xưởng.',
  },
  [WORKSHOP_BLANK_REASONS.ORDER_NOT_PROCESSING]: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ đặt phôi cho đơn đã cọc và đang xử lý.',
  },
  [WORKSHOP_BLANK_REASONS.ALREADY_ORDERED]: {
    status: HttpStatus.CONFLICT,
    message:
      'Nhẫn này đã có phôi đang đặt hoặc đã nhận. Nếu phôi bị hỏng, hãy ghi hỏng hoặc hủy phôi đó trước.',
  },
  [WORKSHOP_BLANK_REASONS.STATE_CHANGED]: {
    status: HttpStatus.CONFLICT,
    message: 'Trạng thái của phôi đã khác. Mời bạn tải lại.',
  },
  [WORKSHOP_BLANK_REASONS.RING_NOT_IN_WORK]: {
    status: HttpStatus.CONFLICT,
    message:
      'Nhẫn không ở bước đang làm nên phôi phải giữ nguyên. Nhẫn đang chờ kiểm tra thì ghi kết quả không đạt trước.',
  },
};

/** Blanks that a workshop makes for one ring. The Gateway has checked `inventory.manage`. */
@Injectable()
export class WorkshopBlanksUseCases {
  constructor(
    @Inject(WORKSHOP_BLANK_REPOSITORY)
    private readonly blanks: WorkshopBlankRepository,
    private readonly files: AssetFiles,
    private readonly readyRings: ReadyRings,
  ) {}

  async list({
    actor,
    pagination: { page, limit },
    status,
  }: WorkshopBlankListRequest): Promise<PaginatedGrpcResult<WorkshopBlank>> {
    requireUserActor(parseVerifiedActor(actor));
    if (status && !WORKSHOP_BLANK_FILTERS.includes(status)) {
      throw new BadRequestException('Invalid filter');
    }
    const { items, total } = await this.blanks.list(
      status || undefined,
      getPaginationOffset(page, limit),
    );
    return {
      data: await this.show(items),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  order(request: WorkshopBlankOrderRequest): Promise<WorkshopBlank> {
    const now = new Date();
    return this.change(request.actor, now, (by) => {
      const { ringItemComponentId } = request;
      const terms = readTerms(request, now);
      if (!isUUID(ringItemComponentId)) {
        throw new Refusal(WORKSHOP_BLANK_REASONS.PART_NOT_FOUND);
      }
      return this.blanks.order({
        ...by,
        componentId: ringItemComponentId.toLowerCase(),
        terms,
      });
    });
  }

  changeTerms(request: WorkshopBlankChangeRequest): Promise<WorkshopBlank> {
    const now = new Date();
    return this.change(request.actor, now, (by) =>
      this.blanks.change({
        ...by,
        blankId: requireId(request.workshopBlankId),
        terms: readChanges(request, now),
      }),
    );
  }

  async check(request: WorkshopBlankCheckRequest): Promise<WorkshopBlank> {
    const blank = await this.change(request.actor, new Date(), (by) => {
      const { result, reason } = request;
      if (!WORKSHOP_BLANK_CHECKS.includes(result)) {
        throw refused('result', 'phải là PASSED hoặc FAILED');
      }
      return this.blanks.check({
        ...by,
        blankId: requireId(request.workshopBlankId),
        result,
        // Nothing keeps a reason of a blank that is fine.
        reason: result === 'FAILED' ? readReason(reason) : undefined,
      });
    });
    if (request.result === 'PASSED') this.readyRings.partsCame();
    return blank;
  }

  /** Of a blank that a Jeweler has: it broke, and another one can be ordered. */
  cancel(request: WorkshopBlankCancelRequest): Promise<WorkshopBlank> {
    return this.change(request.actor, new Date(), (by) =>
      this.blanks.cancel({
        ...by,
        blankId: requireId(request.workshopBlankId),
        reason: readReason(request.reason),
      }),
    );
  }

  private async change(
    actor: VerifiedActor,
    now: Date,
    work: (by: {
      readonly actorUserId: string;
      readonly now: Date;
    }) => Promise<StoredWorkshopBlank>,
  ): Promise<WorkshopBlank> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const changed = await answerRefusals(TEXTS, () =>
      work({ actorUserId: userId, now }),
    );
    const [blank] = await this.show([changed]);
    return blank;
  }

  private async show(
    blanks: readonly StoredWorkshopBlank[],
  ): Promise<WorkshopBlank[]> {
    const links = new AssetLinks();
    const shown = blanks.map((blank) => toWorkshopBlank(blank, links));
    await this.files.attachPrivateUrls(links.all);
    return shown;
  }
}

function requireId(id: string): string {
  if (!isUUID(id)) throw new Refusal(WORKSHOP_BLANK_REASONS.NOT_FOUND);
  return id.toLowerCase();
}

function toWorkshopBlank(
  { design, quoted, ordered, ...blank }: StoredWorkshopBlank,
  links: AssetLinks,
): WorkshopBlank {
  return {
    workshopBlankId: ordered?.id,
    status: blank.status,
    ringItemComponentId: blank.componentId,
    orderId: blank.orderId,
    orderCode: blank.orderCode,
    ringItemId: blank.ringItemId,
    itemNo: blank.itemNo,
    templateName: design.templateName,
    materialName: design.materialName,
    ringSizeCode: design.ringSizeCode,
    model: design.glbAssetId ? links.to(design.glbAssetId) : undefined,
    quoted: { ...quoted, unitCostVnd: quoted.unitCostVnd?.toString() },
    supplierName: ordered?.supplierName,
    unitCostVnd: ordered?.unitCostVnd.toString(),
    cadReference: ordered?.cadReference,
    expectedAt: ordered?.expectedAt,
    checkedAt: ordered?.checkedAt?.toISOString(),
    checkedBy: ordered?.checkedBy,
    reason: ordered?.reason,
    orderedBy: ordered?.orderedBy,
    createdAt: ordered?.createdAt.toISOString(),
    updatedAt: ordered?.updatedAt.toISOString(),
    ringInWork: blank.isRingInWork,
    claimId: blank.exchange?.claimId,
    claimCode: blank.exchange?.claimCode,
  };
}
