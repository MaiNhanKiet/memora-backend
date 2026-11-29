import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  GetPickupOrderContextResponse,
  PickupOrderRingVersion,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { OrderHandoverRepository } from '../application/order-handover.repository';
import { isFinalPaymentSatisfied } from '../application/ordering-state';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';

@Injectable()
export class PrismaOrderHandoverRepository implements OrderHandoverRepository {
  constructor(private readonly prisma: PrismaService) {}

  getContext(orderId: string): Promise<GetPickupOrderContextResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      return this.readContext(tx, orderId);
    });
  }

  markReady(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const context = await this.readContext(tx, orderId);
      this.requirePickupItems(context, items);
      if (context.finalConfirmationId !== finalConfirmationId) {
        throw new ConflictException('Final Confirmation changed');
      }
      if (
        context.status === 'READY_FOR_HANDOVER' ||
        context.status === 'COMPLETED'
      )
        return context.status;
      if (context.status !== 'IN_PRODUCTION')
        throw new ConflictException('Order is not in production');
      return this.setStatus(tx, orderId, 'READY_FOR_HANDOVER');
    });
  }

  complete(
    orderId: string,
    finalConfirmationId: string,
    items: readonly PickupOrderRingVersion[],
  ): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const context = await this.readContext(tx, orderId);
      this.requirePickupItems(context, items);
      if (context.finalConfirmationId !== finalConfirmationId) {
        throw new ConflictException('Final Confirmation changed');
      }
      if (context.status === 'COMPLETED') return context.status;
      if (
        context.status !== 'READY_FOR_HANDOVER' ||
        !context.finalPaymentSatisfied ||
        !context.invoiceIssued
      ) {
        throw new ConflictException(
          'Order is not eligible for pickup completion',
        );
      }
      return this.setStatus(tx, orderId, 'COMPLETED');
    });
  }

  private async lockOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  }

  private async setStatus(
    tx: Prisma.TransactionClient,
    orderId: string,
    status: string,
  ): Promise<string> {
    await tx.$executeRaw`
      UPDATE ordering.orders SET status = ${status}, updated_at = now() WHERE id = ${orderId}::uuid
    `;
    return status;
  }

  private async readContext(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<GetPickupOrderContextResponse> {
    const order = await tx.orders.findUnique({
      where: { id: orderId },
      include: ORDER_WITH_RELATIONS_INCLUDE,
    });
    if (!order) throw new NotFoundException('Order not found');
    const confirmation = await tx.final_confirmations.findFirst({
      where: {
        order_id: orderId,
        status: 'ACTIVE',
        quote_id: order.current_quote_id ?? undefined,
        confirmed_by_customer_identity_id: order.owner_customer_identity_id,
      },
      include: { final_confirmation_items: true },
    });
    const confirmedVersions = new Map(
      confirmation?.final_confirmation_items.map((item) => [
        item.ring_item_id,
        item.ring_item_version_id,
      ]),
    );
    const items = order.ring_items.flatMap((item) => {
      const version = confirmedVersions.get(item.id);
      return version && version === item.current_version_id
        ? [{ ringItemId: item.id, ringItemVersionId: version }]
        : [];
    });
    const validConfirmation =
      order.quotes_orders_current_quote_idToquotes?.quote_type === 'FINAL' &&
      order.quotes_orders_current_quote_idToquotes.status === 'ACCEPTED' &&
      items.length >= 1 &&
      items.length <= 2 &&
      items.length === confirmedVersions.size &&
      items.length === order.ring_items.length;
    const payments = await tx.payment_transactions.findMany({
      where: { order_id: orderId },
    });
    return {
      orderId,
      status: order.status,
      fulfillmentMode: order.fulfillment_mode ?? '',
      ownerIdentityId: order.owner_customer_identity_id,
      recipientName: order.recipient_name ?? undefined,
      finalConfirmationId: validConfirmation ? confirmation?.id : undefined,
      items: validConfirmation ? items : [],
      finalPaymentSatisfied: isFinalPaymentSatisfied(
        toOrderDetailRecord(order),
        payments.map(toPaymentTransactionRecord),
      ),
      invoiceIssued: Boolean(
        order.invoice_no && order.invoice_asset_key && order.invoice_issued_at,
      ),
      allNone: Boolean(
        order.ring_items.length &&
        order.ring_items.every(
          (item) =>
            item
              .ring_item_versions_ring_items_current_version_idToring_item_versions
              ?.personalization_package === 'NONE',
        ),
      ),
    };
  }

  private requirePickupItems(
    context: GetPickupOrderContextResponse,
    evidence: readonly PickupOrderRingVersion[],
  ): void {
    const items = context.items ?? [];
    const versions = new Map(
      evidence.map(({ ringItemId, ringItemVersionId }) => [
        ringItemId,
        ringItemVersionId,
      ]),
    );
    if (
      context.fulfillmentMode !== 'PICKUP' ||
      !context.allNone ||
      !context.finalConfirmationId ||
      items.length !== evidence.length ||
      items.length !== versions.size ||
      items.some(
        ({ ringItemId, ringItemVersionId }) =>
          versions.get(ringItemId) !== ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Proof does not match the confirmed All-NONE pickup order',
      );
    }
  }
}
