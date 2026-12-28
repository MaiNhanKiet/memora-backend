import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { ScheduledDeliveries } from '../application/scheduled-deliveries.port';

@Injectable()
export class PrismaScheduledDeliveries implements ScheduledDeliveries {
  constructor(private readonly prisma: LegacyPrismaService) {}

  orderIdsOn(date: string): Promise<string[]> {
    return this.scheduledOrderIds('DELIVERY', date);
  }

  pickupOrderIdsOn(date: string): Promise<string[]> {
    return this.scheduledOrderIds('PICKUP', date);
  }

  private async scheduledOrderIds(
    mode: 'DELIVERY' | 'PICKUP',
    date: string,
  ): Promise<string[]> {
    const rows = await this.prisma.appointments.findMany({
      where: {
        mode,
        status: 'SCHEDULED',
        scheduled_date: new Date(`${date}T00:00:00.000Z`),
      },
      select: { order_id: true },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    return [...new Set(rows.map((row) => row.order_id))];
  }
}
