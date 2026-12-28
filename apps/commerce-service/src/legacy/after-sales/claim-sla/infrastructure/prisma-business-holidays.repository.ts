import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { BusinessHolidays } from '../application/business-holidays.port';

function dateValue(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

@Injectable()
export class PrismaBusinessHolidays implements BusinessHolidays {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async listBetween(from: string, to: string): Promise<string[]> {
    const rows = await this.prisma.business_holidays.findMany({
      where: { holiday_date: { gte: dateValue(from), lte: dateValue(to) } },
      select: { holiday_date: true },
      orderBy: { holiday_date: 'asc' },
    });
    return rows.map((row) => row.holiday_date.toISOString().slice(0, 10));
  }
}
