import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { DEFAULT_SUCCESS_MESSAGE } from '@app/common';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import { OrderInvoiceDetailDto, PaymentReceiptDetailDto } from '../dto';

function ApiSalesDocumentResponse(type: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(type),
    ApiResponse({
      status: 200,
      description:
        'Issued document details by default, PDF attachment with format=pdf',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['statusCode', 'message', 'data'],
            properties: {
              statusCode: { type: 'number', example: 200 },
              message: { type: 'string', example: DEFAULT_SUCCESS_MESSAGE },
              data: { $ref: getSchemaPath(type) },
            },
          },
        },
        'application/pdf': { schema: { type: 'string', format: 'binary' } },
      },
    }),
    ApiResponse({
      status: 403,
      description: 'Caller has no verified customer identity',
    }),
    ApiResponse({
      status: 404,
      description: 'Order or issued document not found',
    }),
    ApiResponse({ status: 503, description: 'PDF is temporarily unavailable' }),
  );
}

export function ApiGetPaymentReceiptDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-021] Get Immutable PayOS Payment Receipt',
      description:
        'The order owner can read or download the receipt for an issued PayOS payment.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiParam({
      name: 'transactionId',
      description: 'Payment transaction UUID',
      type: String,
    }),
    ApiSalesDocumentResponse(PaymentReceiptDetailDto),
    ApiResponse({
      status: 400,
      description: 'Invalid UUID or format, or payment cannot have a receipt',
    }),
  );
}

export function ApiGetOrderInvoiceDocs() {
  return applyDecorators(
    ApiAllowGuest({ verified: true }),
    ApiOperation({
      summary: '[ORDER-022] Get Issued Order Invoice',
      description:
        'The order owner can read or download the invoice issued after final payment is satisfied and before handover.',
    }),
    ApiParam({ name: 'orderId', description: 'Order UUID', type: String }),
    ApiSalesDocumentResponse(OrderInvoiceDetailDto),
    ApiResponse({ status: 400, description: 'Invalid order UUID or format' }),
  );
}
