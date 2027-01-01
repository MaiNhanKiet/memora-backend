import { applyDecorators } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  ApiBuyerRoute,
  orderNotFound,
} from '../../checkout-orders/docs/checkout-orders.swagger';
import {
  OrderDocumentDto,
  OrderInvoiceDto,
  PaymentReceiptDto,
} from '../dto/receipts-invoices.dto';

const FILES =
  'A receipt for each payment, and the invoice for the one that left nothing to pay. Made once when the money comes, sent with its email and never changed. Links end after ten minutes.';

const filesUnavailable = () =>
  ApiServiceUnavailableResponse({
    description:
      '`ORDER_DOCUMENTS_UNAVAILABLE`: a file cannot be made or opened now',
  });

export function ApiListOrderDocumentsDocs() {
  return applyDecorators(
    ApiBuyerRoute('The PDF receipts and invoices of an order', FILES),
    ApiSuccessResponse({ type: OrderDocumentDto, isArray: true }),
    orderNotFound(),
    filesUnavailable(),
  );
}

export function ApiListStaffOrderDocumentsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'The PDF receipts and invoices of an order, for staff',
      description: FILES,
    }),
    ApiSuccessResponse({ type: OrderDocumentDto, isArray: true }),
    orderNotFound(),
    filesUnavailable(),
  );
}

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
