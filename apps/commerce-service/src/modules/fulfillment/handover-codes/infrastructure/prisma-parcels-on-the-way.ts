import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { ParcelsOnTheWay } from '../application/parcels-on-the-way.port';

@Injectable()
export class PrismaParcelsOnTheWay implements ParcelsOnTheWay {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    orderId: string,
    customerId: string,
  ): Promise<{ deliveryId?: string } | undefined> {
    const order = await this.prisma.orders.findFirst({
      where: { id: orderId, customer_id: customerId },
      select: { id: true },
    });
    if (!order) return undefined;
    const delivery = await this.prisma.deliveries.findFirst({
      where: { order_id: orderId, status: 'OUT_FOR_DELIVERY' },
      select: { id: true },
    });
    return { deliveryId: delivery?.id };
  }
}
