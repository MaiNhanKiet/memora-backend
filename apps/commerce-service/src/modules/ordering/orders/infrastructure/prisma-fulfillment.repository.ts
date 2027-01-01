import { Injectable } from '@nestjs/common';
import {
  ORDER_REASONS,
  type OrderPaymentStatus,
  type OrderPaymentType,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import { endDeliveries } from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { deliveriesOf } from '../../shared/infrastructure/stored-deliveries';
import {
  readAddress,
  toJson,
} from '../../shared/infrastructure/stored-order-json';
import type {
  FulfillmentChange,
  FulfillmentRepository,
} from '../application/fulfillment.repository';
import { isFulfillmentOpen, isSameWay } from '../domain/fulfillment-lock';

@Injectable()
export class PrismaFulfillmentRepository implements FulfillmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  change({
    orderId,
    choice,
    recipient,
    feeVnd,
    actorUserId,
    now,
  }: FulfillmentChange): Promise<string | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, orderId);
      const isOpen = isFulfillmentOpen({
        status: order.status,
        payments: payments.map(({ payment_type, status }) => ({
          type: payment_type as OrderPaymentType,
          status: status as OrderPaymentStatus,
        })),
        deliveries: await deliveriesOf(tx, orderId),
      });
      if (!isOpen) return ORDER_REASONS.FULFILLMENT_LOCKED;
      const isSame = isSameWay(
        {
          method: order.fulfillment_method,
          address: readAddress(order.delivery_address),
        },
        choice,
      );
      const isAskedFor = payments.some(
        ({ payment_type, status }) =>
          payment_type === 'BALANCE' && status === 'PENDING',
      );
      if (!isSame && (feeVnd === undefined || isAskedFor)) {
        return ORDER_REASONS.BALANCE_CHANGED;
      }
      const newFeeVnd =
        isSame || feeVnd === undefined ? order.delivery_fee_vnd : feeVnd;
      const { count: endedDays } = isSame
        ? { count: 0 }
        : await endDeliveries(tx, {
            orderId,
            statuses: ['PROPOSED', 'HOLD'],
            now,
          });
      if (!isSame) await withdrawRequest(tx, { orderId, now, actorUserId });
      const address = choice.address ? toJson(choice.address) : null;
      await tx.orders.update({
        where: { id: orderId },
        data: {
          fulfillment_method: choice.method,
          delivery_address: address ?? Prisma.DbNull,
          delivery_fee_vnd: newFeeVnd,
          recipient_name: recipient.name,
          recipient_phone: recipient.phone ?? null,
          updated_at: now,
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_FULFILLMENT_CHANGED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          fulfillment_method: [order.fulfillment_method, choice.method],
          delivery_address: [order.delivery_address, address],
          delivery_fee_vnd: [Number(order.delivery_fee_vnd), Number(newFeeVnd)],
          recipient_name: [order.recipient_name, recipient.name],
          recipient_phone: [order.recipient_phone, recipient.phone ?? null],
          ...(endedDays > 0 && { delivery_hold: ['HOLD', 'CANCELLED'] }),
        },
      });
      return undefined;
    });
  }
}
