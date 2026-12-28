import { Injectable } from '@nestjs/common';
import {
  ORDER_REASONS,
  type OrderPaymentStatus,
  type OrderPaymentType,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { toJson } from '../../shared/infrastructure/stored-order-json';
import type {
  FulfillmentChange,
  FulfillmentRepository,
} from '../application/fulfillment.repository';
import { isFulfillmentOpen } from '../domain/fulfillment-lock';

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
      });
      if (!isOpen) return ORDER_REASONS.FULFILLMENT_LOCKED;
      const address = choice.address ? toJson(choice.address) : null;
      await tx.orders.update({
        where: { id: orderId },
        data: {
          fulfillment_method: choice.method,
          delivery_address: address ?? Prisma.DbNull,
          delivery_fee_vnd: feeVnd,
          recipient_name: recipient.name,
          recipient_phone: recipient.phone,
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
          delivery_fee_vnd: [Number(order.delivery_fee_vnd), Number(feeVnd)],
          recipient_name: [order.recipient_name, recipient.name],
          recipient_phone: [order.recipient_phone, recipient.phone],
        },
      });
      return undefined;
    });
  }
}
