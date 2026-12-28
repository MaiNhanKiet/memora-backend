import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PaymentTransactionDetailDto } from '../dto';

const bearer = ApiBearerAuth('bearer');
const unauthorized = ApiResponse({
  status: 401,
  description: 'Missing or invalid access token',
});
const forbidden = (reason?: string) =>
  ApiResponse({
    status: 403,
    description: reason ?? 'Caller lacks the required permission or ownership',
  });
const notFound = (resource: string) =>
  ApiResponse({
    status: 404,
    description: `${resource} not found`,
  });

export function ApiCreateRefundRequestDocs() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-023] Create Refund Request (Staff / Admin)',
      description:
        'Creates a refund request linked to a successful payment. After handover, send claimId for a verified ring return. The refund is capped by the returned ring’s paid allocation and locked Final Quote.',
    }),
    ApiParam({
      name: 'transactionId',
      description: 'Transaction UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: PaymentTransactionDetailDto,
      status: 201,
      description: 'Refund request created successfully with PENDING status',
    }),
    ApiResponse({
      status: 400,
      description: 'Invalid refund amount or missing reason',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Original payment transaction'),
    ApiResponse({
      status: 409,
      description:
        'Return proof or paid allocation is missing, or the requested amount exceeds the refundable balance',
    }),
    ApiResponse({
      status: 503,
      description: 'Return receipt verification is unavailable',
    }),
  );
}

export function ApiReconcilePaymentTransaction() {
  return applyDecorators(
    bearer,
    ApiOperation({
      summary: '[ORDER-020] Actively reconcile payment status with PayOS',
      description:
        'Queries PayOS API for transaction status and syncs database if payment was completed but webhook missed.',
    }),
    ApiParam({
      name: 'transactionId',
      description: 'Payment transaction UUID',
      type: String,
    }),
    ApiSuccessResponse({
      type: PaymentTransactionDetailDto,
      status: 200,
      description: 'Reconciled transaction detail',
    }),
    ApiResponse({
      status: 400,
      description: 'Failed to reconcile payment with PayOS',
    }),
    unauthorized,
    forbidden('Caller lacks the required permission'),
    notFound('Transaction'),
  );
}
