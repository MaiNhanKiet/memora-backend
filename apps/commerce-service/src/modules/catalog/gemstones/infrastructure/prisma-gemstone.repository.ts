import { Injectable } from '@nestjs/common';
import type { gemstones, Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PriceBook } from '../../../shared/price-book/price-book';
import { availableStock } from '../../../shared/stock-levels/available-stock';
import { AssetLinks } from '../../shared/application/catalog-assets.port';
import { CatalogKeyExistsError } from '../../shared/application/catalog-errors';
import {
  toGemstone,
  type Audience,
} from '../../shared/infrastructure/catalog-views';
import {
  isPrismaError,
  sameMoment,
  versionedUpdate,
} from '../../shared/infrastructure/versioned-update';
import type {
  GemstoneQuery,
  GemstoneRepository,
  GemstoneView,
} from '../application/gemstone.repository';

@Injectable()
export class PrismaGemstoneRepository implements GemstoneRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: GemstoneQuery, audience: Audience) {
    const text = { contains: query.search, mode: 'insensitive' } as const;
    const where: Prisma.gemstonesWhereInput = {
      gemstone_type: query.gemstoneType,
      shape: query.shape,
      color: query.color,
      ...(audience === 'PUBLIC' && {
        is_active: true,
        gemstone_types: { is_active: true },
      }),
      ...(query.search !== undefined && {
        OR: [{ sku: text }, { name: text }],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.gemstones.findMany({
        where,
        orderBy: [{ gemstone_type: 'asc' }, { sku: 'asc' }],
        skip: query.skip,
        take: query.take,
      }),
      this.prisma.gemstones.count({ where }),
    ]);
    const { items, links } = await this.toViews(rows, audience);
    return { items, total, links };
  }

  async typeExists(code: string): Promise<boolean> {
    const row = await this.prisma.gemstone_types.findUnique({
      where: { code },
      select: { code: true },
    });
    return row !== null;
  }

  async create(
    gemstone: Parameters<GemstoneRepository['create']>[0],
  ): Promise<GemstoneView> {
    try {
      const row = await this.prisma.gemstones.create({
        data: {
          sku: gemstone.sku,
          name: gemstone.name,
          gemstone_type: gemstone.gemstoneType,
          origin: gemstone.origin,
          shape: gemstone.shape,
          length_mm: gemstone.lengthMm,
          width_mm: gemstone.widthMm,
          height_mm: gemstone.heightMm,
          color: gemstone.color,
          glb_asset_id: gemstone.glbAssetId,
        },
      });
      return await this.toView(row);
    } catch (error: unknown) {
      // `sku` is the only unique column.
      if (isPrismaError(error, 'P2002')) throw new CatalogKeyExistsError();
      throw error;
    }
  }

  async update(
    ...[id, expected, changes]: Parameters<GemstoneRepository['update']>
  ): Promise<GemstoneView> {
    const row = await versionedUpdate(
      this.prisma.gemstones.update({
        where: { id, updated_at: expected && sameMoment(expected) },
        data: {
          name: changes.name,
          glb_asset_id: changes.glbAssetId,
          is_active: changes.isActive,
          updated_at: new Date(),
        },
      }),
      () => this.prisma.gemstones.findUnique({ where: { id } }),
    );
    return this.toView(row);
  }

  private async toView(row: gemstones): Promise<GemstoneView> {
    const { items, links } = await this.toViews([row], 'ADMIN');
    return { gemstone: items[0], links };
  }

  private async toViews(rows: readonly gemstones[], audience: Audience) {
    const gemstoneIds = rows.map(({ id }) => id);
    const [prices, stock] = await Promise.all([
      PriceBook.load(this.prisma, { at: new Date(), gemstoneIds }),
      availableStock(this.prisma, { gemstoneIds }),
    ]);
    const links = new AssetLinks();
    return {
      items: rows.map((row) =>
        toGemstone(row, { prices, stock }, links, audience),
      ),
      links: links.all,
    };
  }
}
