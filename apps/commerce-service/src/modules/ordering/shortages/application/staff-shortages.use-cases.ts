import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  SHORTAGE_REASONS,
  STOCK_LOT_KINDS,
  type MissingPart,
  type MissingRingPart,
  type PaginatedGrpcResult,
  type ShortageAnswerRequest,
  type ShortageListRequest,
} from '@app/contracts';
import { ChoiceNotices } from './choice-notices';
import { shortageRefusal } from './shortage-errors';
import { readAnswer } from './shortage-input';
import {
  SHORTAGE_QUERIES,
  SHORTAGE_REPOSITORY,
  type MissingPartRow,
  type MissingRingPartRow,
  type ShortageQueries,
  type ShortageRepository,
} from './shortage.repository';

/** The Gateway has checked `inventory.manage`. */
@Injectable()
export class StaffShortagesUseCases {
  constructor(
    @Inject(SHORTAGE_QUERIES) private readonly queries: ShortageQueries,
    @Inject(SHORTAGE_REPOSITORY)
    private readonly shortages: ShortageRepository,
    private readonly notices: ChoiceNotices,
  ) {}

  async list({
    pagination: { page, limit },
    kind,
  }: ShortageListRequest): Promise<PaginatedGrpcResult<MissingPart>> {
    if (kind && !STOCK_LOT_KINDS.includes(kind)) {
      throw new BadRequestException('Invalid filter');
    }
    const { items, total } = await this.queries.list(
      kind || undefined,
      getPaginationOffset(page, limit),
    );
    return {
      data: items.map(toMissingPart),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  /** The customer is told each time the answer is another one. */
  async answer(request: ShortageAnswerRequest): Promise<MissingRingPart> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { shortageId } = request;
    const now = new Date();
    const answer = readAnswer(request, now);
    const notFound = { refused: SHORTAGE_REASONS.NOT_FOUND };
    if (!isUUID(shortageId)) throw shortageRefusal(notFound);
    const outcome = await this.shortages.answer({
      shortageId,
      answer,
      actorUserId: userId,
      now,
    });
    if ('refused' in outcome) throw shortageRefusal(outcome);
    if (outcome.changed)
      this.notices.answered(outcome.changed, shortageId, now);
    const row = await this.queries.find(shortageId);
    if (!row) throw shortageRefusal(notFound);
    return toMissingRingPart(row);
  }
}

function toMissingPart(part: MissingPartRow): MissingPart {
  return {
    kind: part.kind,
    ...(part.kind === 'BLANK'
      ? { ringVariantId: part.skuId }
      : { gemstoneId: part.skuId }),
    sku: part.sku,
    name: part.name,
    totalMissing: part.totalMissing,
    shortages: part.shortages.map(toMissingRingPart),
  };
}

function toMissingRingPart(row: MissingRingPartRow): MissingRingPart {
  return {
    shortageId: row.id,
    orderId: row.orderId,
    orderCode: row.orderCode,
    ringItemId: row.ringItemId,
    itemNo: row.itemNo,
    positionCode: row.positionCode,
    missingQuantity: row.missingQuantity,
    depositPaidAt: row.depositPaidAt.toISOString(),
    expectedAt: row.expectedAt,
    unavailable: row.isUnavailable,
    managerNote: row.note,
    customerChoice: row.choice,
    chosenAt: row.chosenAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
    claimId: row.claim?.id,
    claimCode: row.claim?.code,
  };
}
