import { applyDecorators } from '@nestjs/common';
import { ApiConflictResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ApiBuyerRoute,
  orderNotFound,
} from '../../checkout-orders/docs/checkout-orders.swagger';
import {
  OrderInvoiceDto,
  PaymentReceiptDto,
} from '../dto/receipts-invoices.dto';

export function ApiGetPaymentReceiptDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'The receipt of one payment or refund',
      'Made from the order each time it is read.',
    ),
    ApiSuccessResponse({ type: PaymentReceiptDto }),
    orderNotFound('`ORDER_PAYMENT_NOT_FOUND`: not a payment of this order.'),
    ApiConflictResponse({
      description: '`ORDER_RECEIPT_NOT_READY`: the money has not come yet',
    }),
  );
}

export function ApiGetOrderInvoiceDocs() {
  return applyDecorators(
    ApiBuyerRoute(
      'The invoice of an order',
      'Made from the order each time it is read, so it also shows what was paid or given back later.',
    ),
    ApiSuccessResponse({ type: OrderInvoiceDto }),
    orderNotFound(),
    ApiConflictResponse({
      description: '`ORDER_INVOICE_NOT_READY`: the deposit is not paid',
    }),
  );
}
