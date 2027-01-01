import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { DELIVERY_PLAN_TRANSACTION } from '../../../shared/deliveries/lock-delivery-plan';
import { cancelPaidOrder } from '../../shared/infrastructure/cancel-paid-order';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import type { PaidOrders, StaffCancel } from '../application/paid-orders.port';

@Injectable()
export class PrismaPaidOrders implements PaidOrders {
  constructor(private readonly prisma: PrismaService) {}

  cancel({
    orderId,
    ...cancel
  }: StaffCancel): ReturnType<PaidOrders['cancel']> {
    return this.prisma.$transaction(
      async (tx) => cancelPaidOrder(tx, await lockOrder(tx, orderId), cancel),
      DELIVERY_PLAN_TRANSACTION,
    );
  }
}
