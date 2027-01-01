import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  MAX_PRICE_VND,
  PRICE_REASONS,
  PRICE_TYPES,
  PRICED_ENGRAVING_TYPES,
  type PaginatedGrpcResult,
  type PriceItem,
  type PriceItemCreateRequest,
  type PriceItemListRequest,
  type PricePeriod,
  type PriceVersion,
  type PriceVersionCreateRequest,
  type PriceVersionListRequest,
} from '@app/contracts';
import {
  isInEffect,
  PriceDateInPastError,
  type PriceSpan,
} from '../domain/price-change';
import { priceTargetKey } from '../domain/price-target';
import {
  PRICE_LIST_REPOSITORY,
  PriceChangedConcurrentlyError,
  PriceItemExistsError,
  PriceItemNotFoundError,
  PriceTargetNotFoundError,
  type NewPrice,
  type PriceListRepository,
  type StoredPriceItem,
  type StoredPriceVersion,
} from './price-list.repository';

/** `price.manage` is checked by the Gateway: a Manager changes prices without an approval. */
@Injectable()
export class PriceListUseCases {
  constructor(
    @Inject(PRICE_LIST_REPOSITORY)
    private readonly prices: PriceListRepository,
  ) {}

  async listItems(
    request: PriceItemListRequest,
  ): Promise<PaginatedGrpcResult<PriceItem>> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { page, limit } = request.pagination;
    const now = new Date();
    const { items, total } = await this.prices.listItems({
      priceType: request.priceType || undefined,
      templateId: request.ringTemplateId
        ? requireUuid(request.ringTemplateId, 'ringTemplateId')
        : undefined,
      search: request.search?.trim() || undefined,
      now,
      ...getPaginationOffset(page, limit),
    });
    return {
      data: items.map((item) => toPriceItem(item, now)),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async createItem(request: PriceItemCreateRequest): Promise<PriceItem> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const target = PRICE_TYPES.includes(request.priceType)
      ? priceTargetKey(request)
      : null;
    const isKnown =
      target?.column === 'engravingType'
        ? PRICED_ENGRAVING_TYPES.includes(target.value)
        : isUUID(target?.value);
    if (target === null || !isKnown) {
      throw new BadRequestException(PRICE_REASONS.TARGET_INVALID);
    }
    // A start date alone would be lost without a word.
    if (request.effectiveFrom && !request.amountVnd) {
      throw new BadRequestException(PRICE_REASONS.AMOUNT_INVALID);
    }
    const item = await refuse(
      this.prices.createItem({
        priceType: request.priceType,
        target,
        price: request.amountVnd
          ? newPrice(request.amountVnd, request.effectiveFrom)
          : undefined,
        actorUserId: userId,
      }),
    );
    return toPriceItem(item, new Date());
  }

  async listVersions(
    request: PriceVersionListRequest,
  ): Promise<PaginatedGrpcResult<PriceVersion>> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { page, limit } = request.pagination;
    const { items, total } = await refuse(
      this.prices.listVersions(
        requireUuid(request.priceItemId, 'priceItemId'),
        getPaginationOffset(page, limit),
      ),
    );
    const now = new Date();
    return {
      data: items.map((version) => toPriceVersion(version, now)),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async changePrice(request: PriceVersionCreateRequest): Promise<PriceVersion> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const version = await refuse(
      this.prices.changePrice({
        priceItemId: requireUuid(request.priceItemId, 'priceItemId'),
        price: newPrice(request.amountVnd, request.effectiveFrom),
        actorUserId: userId,
      }),
    );
    return toPriceVersion(version, new Date());
  }
}

function newPrice(
  amountVnd: string | undefined,
  effectiveFrom: string | undefined,
): NewPrice {
  const amount = /^\d{1,12}$/.test(amountVnd ?? '') ? Number(amountVnd) : NaN;
  if (!(amount <= MAX_PRICE_VND)) {
    throw new BadRequestException(PRICE_REASONS.AMOUNT_INVALID);
  }
  if (effectiveFrom && !isISO8601(effectiveFrom, { strict: true })) {
    throw new BadRequestException('Invalid effectiveFrom parameter');
  }
  return {
    amountVnd: BigInt(amount),
    startsAt: effectiveFrom ? new Date(effectiveFrom) : undefined,
  };
}

function requireUuid(value: string | undefined, field: string): string {
  if (!isUUID(value)) {
    throw new BadRequestException(`Invalid ${field} parameter`);
  }
  return value as string;
}

async function refuse<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    if (error instanceof PriceTargetNotFoundError) {
      throw new NotFoundException(PRICE_REASONS.TARGET_NOT_FOUND);
    }
    if (error instanceof PriceItemNotFoundError) {
      throw new NotFoundException(PRICE_REASONS.ITEM_NOT_FOUND);
    }
    if (error instanceof PriceItemExistsError) {
      throw new ConflictException(PRICE_REASONS.ITEM_EXISTS);
    }
    if (error instanceof PriceChangedConcurrentlyError) {
      throw new ConflictException(PRICE_REASONS.CHANGED_CONCURRENTLY);
    }
    if (error instanceof PriceDateInPastError) {
      throw new BadRequestException(PRICE_REASONS.DATE_IN_PAST);
    }
    throw error;
  }
}

function toPeriod(span: PriceSpan): PricePeriod {
  return {
    priceVersionId: span.id,
    amountVnd: span.amountVnd.toString(),
    effectiveFrom: span.effectiveFrom.toISOString(),
    effectiveTo: span.effectiveTo?.toISOString(),
  };
}

function toPriceItem(item: StoredPriceItem, now: Date): PriceItem {
  const current = item.openVersions.find((version) => isInEffect(version, now));
  const next = item.openVersions.find(
    ({ effectiveFrom }) => effectiveFrom > now,
  );
  return {
    priceItemId: item.id,
    priceType: item.priceType,
    target: item.target,
    isActive: item.isActive,
    currentPrice: current && toPeriod(current),
    nextPrice: next && toPeriod(next),
  };
}

function toPriceVersion(version: StoredPriceVersion, now: Date): PriceVersion {
  return {
    ...toPeriod(version),
    priceItemId: version.priceItemId,
    state:
      version.effectiveFrom > now
        ? 'SCHEDULED'
        : isInEffect(version, now)
          ? 'CURRENT'
          : 'PAST',
    createdBy: { ...version.createdBy },
    createdAt: version.createdAt.toISOString(),
  };
}
