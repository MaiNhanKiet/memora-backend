import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { ScheduledDeliveries } from '../application/scheduled-deliveries.port';

@Injectable()
export class PrismaScheduledDeliveries implements ScheduledDeliveries {
  constructor(private readonly prisma: PrismaService) {}

  async orderIdsOn(date: string): Promise<string[]> {
    const rows = await this.prisma.appointments.findMany({
      where: {
        mode: 'DELIVERY',
        status: 'SCHEDULED',
        scheduled_date: new Date(`${date}T00:00:00.000Z`),
      },
      select: { order_id: true },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    return [...new Set(rows.map((row) => row.order_id))];
  }
}
