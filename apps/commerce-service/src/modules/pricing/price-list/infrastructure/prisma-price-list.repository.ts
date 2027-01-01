import { Injectable } from '@nestjs/common';
import {
  PRICED_ENGRAVING_TYPES,
  type PricedEngravingType,
  type PriceTarget,
  type PriceType,
} from '@app/contracts';
import {
  Prisma,
  type price_versions,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { ENGRAVING_NAMES } from '../../../shared/price-book/engraving-names';
import {
  PriceChangedConcurrentlyError,
  PriceItemExistsError,
  PriceItemNotFoundError,
  PriceTargetNotFoundError,
  type NewPrice,
  type Page,
  type PriceListRepository,
  type StoredPriceItem,
  type StoredPriceVersion,
} from '../application/price-list.repository';
import { planPriceChange, type PriceSpan } from '../domain/price-change';
import type { PriceTargetKey } from '../domain/price-target';

const TARGET_COLUMNS = {
  materialId: 'material_id',
  ringTemplateId: 'ring_template_id',
  ringVariantId: 'ring_variant_id',
  gemstoneId: 'gemstone_id',
  engravingType: 'engraving_type',
} as const satisfies Record<PriceTargetKey['column'], string>;

const TARGET_SELECT = {
  materials: { select: { id: true, code: true, name: true } },
  ring_templates: { select: { id: true, code: true, name: true } },
  ring_variants: {
    select: {
      id: true,
      sku: true,
      ring_templates: { select: { name: true } },
      materials: { select: { name: true } },
      ring_sizes: { select: { code: true } },
    },
  },
  gemstones: { select: { id: true, sku: true, name: true } },
} satisfies Prisma.price_itemsInclude;

const AUTHOR_SELECT = {
  users: { select: { id: true, full_name: true } },
} satisfies Prisma.price_versionsInclude;

/** The versions that can still matter: in effect, or scheduled. */
const notEnded = (now: Date) =>
  ({
    where: { OR: [{ effective_to: null }, { effective_to: { gt: now } }] },
    orderBy: { effective_from: 'asc' },
  }) satisfies Prisma.price_items$price_versionsArgs;

@Injectable()
export class PrismaPriceListRepository implements PriceListRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listItems(query: Parameters<PriceListRepository['listItems']>[0]) {
    const where = toItemsWhere(query);
    const [rows, total] = await Promise.all([
      this.prisma.price_items.findMany({
        where,
        include: { ...TARGET_SELECT, price_versions: notEnded(query.now) },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.price_items.count({ where }),
    ]);
    return { items: rows.map(toStoredItem), total };
  }

  async createItem(
    input: Parameters<PriceListRepository['createItem']>[0],
  ): Promise<StoredPriceItem> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const { id } = await tx.price_items.create({
          data: {
            price_type: input.priceType,
            [TARGET_COLUMNS[input.target.column]]: input.target.value,
          },
          select: { id: true },
        });
        if (input.price) {
          await savePrice(tx, id, input.price, input.actorUserId);
        }
        const row = await tx.price_items.findUniqueOrThrow({
          where: { id },
          include: { ...TARGET_SELECT, price_versions: notEnded(new Date()) },
        });
        return toStoredItem(row);
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new PriceItemExistsError();
        if (error.code === 'P2003') throw new PriceTargetNotFoundError();
      }
      throw error;
    }
  }

  async listVersions(priceItemId: string, page: Page) {
    const item = await this.prisma.price_items.findUnique({
      where: { id: priceItemId },
      select: { id: true },
    });
    if (item === null) throw new PriceItemNotFoundError();
    const where = { price_item_id: priceItemId };
    const [rows, total] = await Promise.all([
      this.prisma.price_versions.findMany({
        where,
        include: AUTHOR_SELECT,
        orderBy: { effective_from: 'desc' },
        ...page,
      }),
      this.prisma.price_versions.count({ where }),
    ]);
    return { items: rows.map(toStoredVersion), total };
  }

  async changePrice({
    priceItemId,
    price,
    actorUserId,
  }: Parameters<
    PriceListRepository['changePrice']
  >[0]): Promise<StoredPriceVersion> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM pricing.price_items
          WHERE id = ${priceItemId}::uuid
          FOR UPDATE`;
        if (locked.length === 0) throw new PriceItemNotFoundError();
        return savePrice(tx, priceItemId, price, actorUserId);
      });
    } catch (error: unknown) {
      if (isOverlap(error)) throw new PriceChangedConcurrentlyError();
      throw error;
    }
  }
}

/** The caller holds the lock of the item, so the versions and the clock are read after it. */
async function savePrice(
  tx: Prisma.TransactionClient,
  priceItemId: string,
  price: NewPrice,
  actorUserId: string,
): Promise<StoredPriceVersion> {
  const now = new Date();
  const versions = await tx.price_versions.findMany({
    where: { price_item_id: priceItemId, ...notEnded(now).where },
  });
  const change = planPriceChange(versions.map(toSpan), price.startsAt, now);

  if (change.kind === 'INSERT' && change.endsVersionId !== null) {
    await tx.price_versions.update({
      where: { id: change.endsVersionId },
      data: { effective_to: change.effectiveFrom },
    });
  }
  const saved =
    change.kind === 'REPLACE'
      ? await tx.price_versions.update({
          where: { id: change.versionId },
          data: {
            amount_vnd: price.amountVnd,
            created_by_user_id: actorUserId,
            created_at: now,
          },
          include: AUTHOR_SELECT,
        })
      : await tx.price_versions.create({
          data: {
            price_item_id: priceItemId,
            amount_vnd: price.amountVnd,
            effective_from: change.effectiveFrom,
            effective_to: change.effectiveTo,
            created_by_user_id: actorUserId,
            created_at: now,
          },
          include: AUTHOR_SELECT,
        });
  await recordAudit(tx, {
    actorUserId,
    action: 'PRICE_CHANGED',
    entityType: 'price_versions',
    entityId: saved.id,
    changes: {
      price_item: priceItemId,
      amount_vnd: [
        change.previousAmountVnd === null
          ? null
          : Number(change.previousAmountVnd),
        Number(price.amountVnd),
      ],
    },
  });
  return toStoredVersion(saved);
}

function toItemsWhere(query: {
  readonly priceType: PriceType | undefined;
  readonly templateId: string | undefined;
  readonly search: string | undefined;
}): Prisma.price_itemsWhereInput {
  const and: Prisma.price_itemsWhereInput[] = [];
  if (query.templateId !== undefined) {
    and.push({
      OR: [
        { ring_template_id: query.templateId },
        { ring_variants: { template_id: query.templateId } },
      ],
    });
  }
  if (query.search !== undefined) {
    const text = { contains: query.search, mode: 'insensitive' } as const;
    const wanted = query.search.toLowerCase();
    and.push({
      OR: [
        { materials: { OR: [{ code: text }, { name: text }] } },
        { ring_templates: { OR: [{ code: text }, { name: text }] } },
        {
          ring_variants: {
            OR: [{ sku: text }, { ring_templates: { name: text } }],
          },
        },
        { gemstones: { OR: [{ sku: text }, { name: text }] } },
        {
          engraving_type: {
            in: PRICED_ENGRAVING_TYPES.filter((type) =>
              `${type} ${ENGRAVING_NAMES[type]}`.toLowerCase().includes(wanted),
            ),
          },
        },
      ],
    });
  }
  return { price_type: query.priceType, AND: and };
}

function toSpan(row: price_versions): PriceSpan {
  return {
    id: row.id,
    amountVnd: row.amount_vnd,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
  };
}

function toStoredVersion(
  row: Prisma.price_versionsGetPayload<{ include: typeof AUTHOR_SELECT }>,
): StoredPriceVersion {
  return {
    ...toSpan(row),
    priceItemId: row.price_item_id,
    createdBy: { userId: row.users.id, fullName: row.users.full_name },
    createdAt: row.created_at,
  };
}

type ItemRow = Prisma.price_itemsGetPayload<{
  include: typeof TARGET_SELECT & { price_versions: true };
}>;

function toStoredItem(row: ItemRow): StoredPriceItem {
  return {
    id: row.id,
    priceType: row.price_type as PriceType,
    target: toTarget(row),
    isActive: row.is_active,
    openVersions: row.price_versions.map(toSpan),
  };
}

function toTarget(row: ItemRow): PriceTarget {
  if (row.materials) return { type: 'MATERIAL', ...row.materials };
  if (row.ring_templates) return { type: 'TEMPLATE', ...row.ring_templates };
  if (row.gemstones) {
    const { id, sku, name } = row.gemstones;
    return { type: 'GEMSTONE', id, code: sku, name };
  }
  if (row.ring_variants) {
    const { id, sku, ring_templates, materials, ring_sizes } =
      row.ring_variants;
    return {
      type: 'VARIANT',
      id,
      code: sku,
      name: `${ring_templates.name}, ${materials.name}, size ${ring_sizes.code}`,
    };
  }
  // CHECK price_items_target_ck: exactly one reference is set, so this is an engraving fee.
  const code = row.engraving_type as PricedEngravingType;
  return { type: 'ENGRAVING', code, name: ENGRAVING_NAMES[code] };
}

const EXCLUSION_VIOLATION = '23P01';

/** EXCLUDE price_versions_no_overlap. Prisma has no error code for it, the driver has. */
function isOverlap(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const meta = error.meta as
    { driverAdapterError?: { cause?: { code?: string } } } | undefined;
  return meta?.driverAdapterError?.cause?.code === EXCLUSION_VIOLATION;
}
