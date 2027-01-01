import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  ALLOCATION_REASONS,
  STOCK_LIMITS,
  type AllocationReleaseRequest,
  type AllocationScrapRequest,
  type RingStock,
} from '@app/contracts';
import {
  answerRefusals,
  Refusal,
  type RefusalTexts,
} from '../../../shared/refusal';
import { invalid } from '../../../shared/ring-configuration';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import {
  ALLOCATION_REPOSITORY,
  type AllocationChange,
  type AllocationRepository,
  type StoredRingStock,
} from './allocation.repository';

const TEXTS: RefusalTexts = {
  [ALLOCATION_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy phần vật tư này.',
  },
  [ALLOCATION_REASONS.STATE_CHANGED]: {
    status: HttpStatus.CONFLICT,
    message: 'Phần vật tư này đã ở trạng thái khác. Mời bạn tải lại.',
  },
  [ALLOCATION_REASONS.RING_NOT_IN_WORK]: {
    status: HttpStatus.CONFLICT,
    message:
      'Nhẫn không ở bước đang làm nên vật tư phải giữ nguyên. Nhẫn đang chờ kiểm tra thì ghi kết quả không đạt trước.',
  },
  [ALLOCATION_REASONS.QUANTITY_TOO_LARGE]: {
    status: HttpStatus.CONFLICT,
    message: 'Số lượng nhiều hơn phần đang giữ.',
  },
  [ALLOCATION_REASONS.NO_OTHER_LOT]: {
    status: HttpStatus.CONFLICT,
    message:
      'Không còn lô nào khác đủ hàng. Hãy ghi số lượng hỏng, hoặc khóa lô này nếu nghi lỗi.',
  },
};

/** Parts of a ring that are held or with a Jeweler. The Gateway has checked `inventory.manage`. */
@Injectable()
export class AllocationsUseCases {
  constructor(
    @Inject(ALLOCATION_REPOSITORY)
    private readonly allocations: AllocationRepository,
    private readonly shortages: ShortageNotices,
  ) {}

  scrap(request: AllocationScrapRequest): Promise<RingStock> {
    return this.change(request, (change) =>
      this.allocations.scrap({
        ...change,
        quantity: readQuantity('quantity', request.quantity, 1),
      }),
    );
  }

  release(request: AllocationReleaseRequest): Promise<RingStock> {
    return this.change(request, (change) =>
      this.allocations.release({
        ...change,
        damagedQuantity: readQuantity(
          'damagedQuantity',
          request.damagedQuantity ?? 0,
          0,
        ),
      }),
    );
  }

  /** An order that misses a part now is told after the commit. */
  private async change(
    {
      actor,
      allocationId,
      reason,
    }: AllocationScrapRequest | AllocationReleaseRequest,
    work: (change: {
      readonly allocationId: string;
      readonly reason: string;
      readonly actorUserId: string;
      readonly now: Date;
    }) => Promise<AllocationChange>,
  ): Promise<RingStock> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const { part, shortOrders } = await answerRefusals(TEXTS, () =>
      work({
        allocationId: requireId(allocationId),
        reason: readReason(reason),
        actorUserId: userId,
        now: new Date(),
      }),
    );
    this.shortages.opened(shortOrders);
    return toRingStock(part);
  }
}

/** Nothing has an id of another form. */
function requireId(id: string): string {
  if (!isUUID(id)) throw new Refusal(ALLOCATION_REASONS.NOT_FOUND);
  return id.toLowerCase();
}

function readReason(value: string | undefined): string {
  const reason = value?.trim() ?? '';
  const { REASON_MIN_LENGTH, REASON_MAX_LENGTH } = STOCK_LIMITS;
  if (reason.length < REASON_MIN_LENGTH || reason.length > REASON_MAX_LENGTH) {
    throw refused(
      'reason',
      `cần từ ${REASON_MIN_LENGTH} đến ${REASON_MAX_LENGTH} ký tự`,
    );
  }
  return reason;
}

function readQuantity(field: string, value: number, min: number): number {
  if (!Number.isInteger(value) || value < min) {
    throw refused(field, `phải là số nguyên từ ${min}`);
  }
  return value;
}

function refused(field: string, message: string): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    ALLOCATION_REASONS.DATA_INVALID,
    [invalid(field, message)],
  );
}

function toRingStock(part: StoredRingStock): RingStock {
  const covered = part.allocations.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );
  return {
    ringItemComponentId: part.componentId,
    ringItemId: part.ringItemId,
    orderId: part.orderId,
    sku: part.sku,
    name: part.name,
    positionCode: part.positionCode,
    quantity: part.quantity,
    quantityMissing: Math.max(0, part.quantity - covered),
    allocations: part.allocations.map((item) => ({ ...item })),
  };
}
