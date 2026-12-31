import { toSafeInt64 } from '@app/common';
import type {
  InvoiceRing,
  OrderDocumentList,
  OrderInvoice,
  PaymentReceipt,
} from '@app/contracts';
import { toPriceEstimateLineDto } from '../../../pricing/estimates/mappers/price-estimate-http.mapper';
import { toAmountsDto } from '../../checkout-orders/mappers/orders-http.mapper';
import type {
  InvoicePaymentDto,
  InvoiceRingDto,
  OrderDocumentDto,
  OrderInvoiceDto,
  PaymentReceiptDto,
} from '../dto/receipts-invoices.dto';

export function toPaymentReceiptDto(
  receipt: PaymentReceipt,
): PaymentReceiptDto {
  return {
    ...toInvoicePaymentDto(receipt),
    orderId: receipt.orderId,
    orderCode: receipt.orderCode,
    buyerName: receipt.buyerName,
    reason: receipt.reason ?? null,
    bankName: receipt.bankName ?? null,
    accountLast4: receipt.accountLast4 ?? null,
  };
}

export function toOrderDocumentDtos({
  items = [],
}: OrderDocumentList): OrderDocumentDto[] {
  return items.map((item) => ({
    documentId: item.documentId,
    paymentId: item.paymentId,
    documentType: item.documentType,
    issuedAt: item.issuedAt,
    fileName: item.fileName,
    sizeBytes: toSafeInt64(item.sizeBytes),
    url: item.url,
    urlExpiresAt: item.urlExpiresAt,
  }));
}

export function toOrderInvoiceDto(invoice: OrderInvoice): OrderInvoiceDto {
  return {
    orderId: invoice.orderId,
    orderCode: invoice.orderCode,
    orderStatus: invoice.orderStatus,
    orderedAt: invoice.orderedAt,
    buyerName: invoice.buyerName,
    recipientName: invoice.recipientName,
    recipientPhone: invoice.recipientPhone ?? null,
    fulfillmentMethod: invoice.fulfillmentMethod,
    deliveryAddress: invoice.deliveryAddress ?? null,
    rings: (invoice.rings ?? []).map(toInvoiceRingDto),
    amounts: toAmountsDto(invoice.amounts),
    payments: (invoice.payments ?? []).map(toInvoicePaymentDto),
  };
}

function toInvoicePaymentDto(
  payment: Pick<
    PaymentReceipt,
    'paymentId' | 'paymentType' | 'amountVnd' | 'paidAt'
  >,
): InvoicePaymentDto {
  return {
    paymentId: payment.paymentId,
    paymentType: payment.paymentType,
    amountVnd: toSafeInt64(payment.amountVnd),
    paidAt: payment.paidAt,
  };
}

function toInvoiceRingDto(ring: InvoiceRing): InvoiceRingDto {
  return {
    itemNo: ring.itemNo,
    templateName: ring.templateName,
    materialName: ring.materialName,
    ringSizeCode: ring.ringSizeCode,
    engravingTypes: ring.engravingTypes ?? [],
    priceVnd: toSafeInt64(ring.priceVnd),
    priceLines: (ring.priceLines ?? []).map(toPriceEstimateLineDto),
    serialNo: ring.serialNo ?? null,
  };
}
