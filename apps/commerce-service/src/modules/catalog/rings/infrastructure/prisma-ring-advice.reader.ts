import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readStoneRules } from '../../../shared/ring-configuration';
import type {
  RingAdviceReader,
  RingsOnSale,
} from '../application/ring-advice.reader.port';
import type { NamedRing } from '../domain/ring-name';
import { loadRingMarket } from './ring-market';

@Injectable()
export class PrismaRingAdviceReader implements RingAdviceReader {
  constructor(private readonly prisma: PrismaService) {}

  async ringsOnSale(): Promise<RingsOnSale> {
    const templates = await this.prisma.ring_templates.findMany({
      where: { is_active: true },
      select: { id: true, code: true, name: true, stone_rules: true },
    });
    const market = await loadRingMarket(
      this.prisma,
      templates.map(({ id, stone_rules }) => ({
        id,
        stoneRules: readStoneRules(stone_rules),
      })),
    );
    return {
      rings: templates.map(({ id, code, name }) => ({
        templateId: id,
        code,
        name,
        blanks: (market.blanks.get(id) ?? []).flatMap((blank) => {
          const material = market.materials.get(blank.materialId);
          return material === undefined ? [] : [{ ...blank, material }];
        }),
      })),
      offers: market.offers,
    };
  }

  async ringNames(): Promise<NamedRing[]> {
    const rows = await this.prisma.ring_templates.findMany({
      select: { id: true, code: true, name: true, is_active: true },
      orderBy: { code: 'asc' },
    });
    return rows.map(({ id, code, name, is_active }) => ({
      id,
      code,
      name,
      isPublished: is_active,
    }));
  }
}
