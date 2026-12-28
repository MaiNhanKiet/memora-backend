import { Injectable } from '@nestjs/common';
import type {
  CatalogGemstoneType,
  CatalogMaterial,
  CatalogRingSize,
} from '@app/contracts';
import type { materials, Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PriceBook } from '../../../shared/price-book/price-book';
import { CatalogKeyExistsError } from '../../shared/application/catalog-errors';
import {
  toGemstoneType,
  toMaterial,
  toRingSize,
  type Audience,
} from '../../shared/infrastructure/catalog-views';
import {
  isPrismaError,
  sameMoment,
  versionedUpdate,
} from '../../shared/infrastructure/versioned-update';
import type { DictionaryRepository } from '../application/dictionary.repository';

@Injectable()
export class PrismaDictionaryRepository implements DictionaryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listMaterials(audience: Audience): Promise<CatalogMaterial[]> {
    const rows = await this.prisma.materials.findMany({
      where: audience === 'PUBLIC' ? { is_active: true } : {},
      orderBy: { code: 'asc' },
    });
    return this.withPrices(rows, audience);
  }

  async createMaterial(
    values: Parameters<DictionaryRepository['createMaterial']>[0],
  ): Promise<CatalogMaterial> {
    const row = await unique(
      this.prisma.materials.create({
        data: {
          code: values.code,
          name: values.name,
          render_color_hex: values.renderColorHex,
          display_info: values.displayInfo as Prisma.InputJsonObject,
        },
      }),
    );
    return (await this.withPrices([row], 'ADMIN'))[0];
  }

  async updateMaterial(
    ...[id, expected, changes]: Parameters<
      DictionaryRepository['updateMaterial']
    >
  ): Promise<CatalogMaterial> {
    const row = await versionedUpdate(
      this.prisma.materials.update({
        where: { id, updated_at: expected && sameMoment(expected) },
        data: {
          name: changes.name,
          render_color_hex: changes.renderColorHex,
          display_info: changes.displayInfo as
            Prisma.InputJsonObject | undefined,
          is_active: changes.isActive,
          updated_at: new Date(),
        },
      }),
      () => this.prisma.materials.findUnique({ where: { id } }),
    );
    return (await this.withPrices([row], 'ADMIN'))[0];
  }

  async listRingSizes(): Promise<CatalogRingSize[]> {
    const rows = await this.prisma.ring_sizes.findMany({
      where: { is_active: true },
      orderBy: { inner_diameter_mm: 'asc' },
    });
    return rows.map(toRingSize);
  }

  async listGemstoneTypes(): Promise<CatalogGemstoneType[]> {
    const rows = await this.prisma.gemstone_types.findMany({
      orderBy: { code: 'asc' },
    });
    return rows.map((row) => toGemstoneType(row, 'ADMIN'));
  }

  async createGemstoneType(
    values: Parameters<DictionaryRepository['createGemstoneType']>[0],
  ): Promise<CatalogGemstoneType> {
    const row = await unique(
      this.prisma.gemstone_types.create({
        data: {
          code: values.code,
          name: values.name,
          display_info: values.displayInfo as Prisma.InputJsonObject,
        },
      }),
    );
    return toGemstoneType(row, 'ADMIN');
  }

  async updateGemstoneType(
    ...[code, expected, changes]: Parameters<
      DictionaryRepository['updateGemstoneType']
    >
  ): Promise<CatalogGemstoneType> {
    const row = await versionedUpdate(
      this.prisma.gemstone_types.update({
        where: { code, updated_at: expected && sameMoment(expected) },
        data: {
          name: changes.name,
          display_info: changes.displayInfo as
            Prisma.InputJsonObject | undefined,
          is_active: changes.isActive,
          updated_at: new Date(),
        },
      }),
      () => this.prisma.gemstone_types.findUnique({ where: { code } }),
    );
    return toGemstoneType(row, 'ADMIN');
  }

  private async withPrices(
    rows: readonly materials[],
    audience: Audience,
  ): Promise<CatalogMaterial[]> {
    const prices = await PriceBook.load(this.prisma, {
      at: new Date(),
      materialIds: rows.map(({ id }) => id),
    });
    return rows.map((row) => toMaterial(row, prices, audience));
  }
}

/** The code is the only unique column of both tables. */
async function unique<T>(insert: Promise<T>): Promise<T> {
  try {
    return await insert;
  } catch (error: unknown) {
    if (isPrismaError(error, 'P2002')) throw new CatalogKeyExistsError();
    throw error;
  }
}
