import { Inject, Injectable } from '@nestjs/common';
import {
  ORDER_REASONS,
  REFUND_REASONS,
  type OrderDocumentList,
  type OrderInvoice,
  type OrderPaymentRequest,
  type OrderRequest,
  type PaymentReceipt,
} from '@app/contracts';
import { requireBuyer } from '../../../shared/buyer';
import { OrderDocuments } from '../../order-documents/application/order-documents';
import { refusal } from '../../shared/application/order-errors';
import { amountsOf } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import type { StoredPayment } from '../../shared/domain/stored-order';
import { PAYMENT_RECORDS, type PaymentRecords } from './payment-records.port';

/**
 * What the pages show is built from the data every time. The PDF files are made once, when the money
 * comes.
 */
@Injectable()
export class DocumentUseCases {
  constructor(
    private readonly orders: OrderViews,
    @Inject(PAYMENT_RECORDS) private readonly payments: PaymentRecords,
    private readonly documents: OrderDocuments,
  ) {}

  async files({ actor, orderId }: OrderRequest): Promise<OrderDocumentList> {
    const { customerId } = requireBuyer(actor);
    return this.documents.list(await this.orders.require(orderId, customerId));
  }

  async filesForStaff(orderId: string): Promise<OrderDocumentList> {
    return this.documents.list(await this.orders.require(orderId));
  }

  async receipt({
    actor,
    orderId,
    paymentId,
  }: OrderPaymentRequest): Promise<PaymentReceipt> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.require(orderId, customerId);
    const id = paymentId.toLowerCase();
    if (!order.payments.some((payment) => payment.id === id)) {
      throw refusal(ORDER_REASONS.PAYMENT_NOT_FOUND);
    }
    const payment = await this.payments.find(id);
    if (!payment?.paidAt) throw refusal(REFUND_REASONS.RECEIPT_NOT_READY);
    const { refund } = payment;
    return {
      paymentId: id,
      paymentType: payment.type,
      amountVnd: String(payment.amountVnd),
      paidAt: payment.paidAt.toISOString(),
      orderId: order.id,
      orderCode: order.orderCode,
      buyerName: order.customer.fullName,
      reason: refund?.reason,
      bankName: refund?.payout?.bankName,
      accountLast4: refund?.payout?.accountLast4,
    };
  }

  async invoice({ actor, orderId }: OrderRequest): Promise<OrderInvoice> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.require(orderId, customerId);
    const done = order.payments.filter(isDone);
    if (!done.some(({ type }) => type === 'DEPOSIT')) {
      throw refusal(REFUND_REASONS.INVOICE_NOT_READY);
    }
    return {
      orderId: order.id,
      orderCode: order.orderCode,
      orderStatus: order.status,
      orderedAt: order.createdAt.toISOString(),
      buyerName: order.customer.fullName,
      recipientName: order.recipientName,
      recipientPhone: order.recipientPhone,
      fulfillmentMethod: order.fulfillmentMethod,
      deliveryAddress: order.address?.address,
      rings: order.rings.map(({ design, ...ring }) => ({
        itemNo: ring.itemNo,
        templateName: design.templateName,
        materialName: design.materialName,
        ringSizeCode: design.ringSizeCode,
        engravingTypes: ring.engravings.map((item) => item.engravingType),
        priceVnd: String(ring.priceVnd),
        priceLines: [...ring.priceLines],
        serialNo: ring.serialNo,
      })),
      amounts: amountsOf(order),
      payments: done.map((payment) => ({
        paymentId: payment.id,
        paymentType: payment.type,
        amountVnd: String(payment.amountVnd),
        paidAt: payment.paidAt.toISOString(),
      })),
    };
  }
}

function isDone(
  payment: StoredPayment,
): payment is StoredPayment & { readonly paidAt: Date } {
  // A fee of a claim is not a part of what the order costs.
  return (
    payment.status === 'SUCCEEDED' &&
    payment.paidAt !== undefined &&
    !payment.fee
  );
}
