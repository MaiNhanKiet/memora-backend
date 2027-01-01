import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  PaymentSummaryDto,
  PayoutAccountDto,
  PayoutPreviewDto,
  RefundDestinationsDto,
  StaffPaymentDto,
} from '../dto/admin-payments.response.dto';

function ApiStaffRoute(
  permission: 'order.read' | 'order.manage',
  summary: string,
  description: string,
  unavailable?: string,
) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`${permission}\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse({ description: unavailable }),
  );
}

/** One payment by its id, and the codes when it is not one for this route. */
function ApiPaymentRoute(options: {
  readonly summary: string;
  readonly description: string;
  readonly type?: Type<unknown>;
  readonly unavailable?: string;
  readonly conflicts: string;
}) {
  const { summary, description, unavailable, conflicts } = options;
  return applyDecorators(
    ApiStaffRoute('order.manage', summary, description, unavailable),
    ApiSuccessResponse({ type: options.type ?? StaffPaymentDto }),
    ApiBadRequestResponse({ description: 'The id or the body is not valid' }),
    ApiNotFoundResponse({ description: '`ORDER_PAYMENT_NOT_FOUND`' }),
    ApiConflictResponse({ description: conflicts }),
  );
}

const NOT_A_REFUND = '`PAYMENT_NOT_A_REFUND`: it is money that came in.';

export function ApiListAdminPaymentsDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'order.read',
      'Payments and refunds',
      'Newest first, by when the money moved. `refund` says how far a refund is.',
    ),
    ApiSuccessResponse({
      type: StaffPaymentDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiPaymentSummaryDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'order.read',
      'Money that came in and went out in a period',
      'Payments that succeeded, by the day in Vietnam the money moved. The refunds that wait are those of now.',
    ),
    ApiSuccessResponse({ type: PaymentSummaryDto }),
    ApiBadRequestResponse({ description: 'The days are not valid' }),
  );
}

export function ApiPayoutBalanceDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'order.manage',
      'The account refunds are paid from',
      'Money is put on it at my.payos.vn.',
      '`PAYOUT_UNAVAILABLE`: PayOS payouts are not configured, or do not answer',
    ),
    ApiSuccessResponse({ type: PayoutAccountDto }),
  );
}

export function ApiRefundDestinationsDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'order.manage',
      'The bank accounts that paid an order, and what can go back',
      'Asks PayOS each time. An account that is not known is no error: `problem` says why.',
    ),
    ApiSuccessResponse({ type: RefundDestinationsDto }),
    ApiNotFoundResponse({ description: '`ORDER_NOT_FOUND`' }),
  );
}

export function ApiOpenRefundDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'order.manage',
      'Open a refund',
      'For money that came late or was not the amount of the deposit, for an order that was paid more than it costs, and again after a refund failed. It sends nothing: send it with `POST /admin/payments/:paymentId/payouts`, or pay it by hand.',
    ),
    ApiSuccessResponse({ type: StaffPaymentDto, status: 201 }),
    ApiBadRequestResponse({ description: 'The body is not valid' }),
    ApiNotFoundResponse({ description: '`ORDER_NOT_FOUND`' }),
    ApiConflictResponse({
      description:
        '`ORDER_REFUND_OPEN`: another refund of the order is open. `ORDER_REFUND_TOO_MUCH`: more than `refundableVnd`. `ORDER_REFUND_SOURCE_INVALID`: `sourcePaymentId` is not a paid deposit or balance of the order, or there is none.',
    }),
  );
}

export function ApiPreviewPayoutDocs() {
  return ApiPaymentRoute({
    summary: 'What sending a refund through PayOS would do',
    description:
      'Asks who paid, the name of the account, the fee and the balance. Sends and writes nothing. What is in the way is in `blockers`, not an error.',
    type: PayoutPreviewDto,
    conflicts: NOT_A_REFUND,
  });
}

export function ApiSendPayoutDocs() {
  return applyDecorators(
    ApiPaymentRoute({
      summary: 'Send a refund through PayOS',
      description:
        'The only route that sends money, once per refund. Pressed again it gives what became of it. `status` PENDING: PayOS works on it or did not answer; it is asked again by itself. `status` FAILED: PayOS refused, `failureReason` says why, and another refund can be opened.',
      unavailable:
        '`PAYOUT_UNAVAILABLE`: payouts are not configured or switched off. Nothing was sent; pay it by hand.',
      conflicts: `${NOT_A_REFUND} \`REFUND_CLOSED\`: it was paid by hand.`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`REFUND_PAYOUT_BLOCKED`: `details` holds the `blockers` of the preview. `REFUND_NAME_NOT_CONFIRMED`: send `confirmAccountName`. Nothing was sent.',
    }),
  );
}

export function ApiRefreshPaymentDocs() {
  return ApiPaymentRoute({
    summary: 'Ask PayOS what became of a deposit, a balance or a payout',
    description:
      'Applies what PayOS says, as its webhook would. It never sends money. A payout is also asked for by itself, every two minutes in the first hour, then less often, for seven days.',
    unavailable:
      '`PAYMENT_UNAVAILABLE` for a deposit or a balance, `PAYOUT_UNAVAILABLE` for a refund: PayOS does not answer. Nothing was changed.',
    conflicts:
      '`PAYMENT_NOT_REFRESHABLE`: the fee of a claim. `REFUND_PAYOUT_NOT_SENT`: nothing was sent yet. `REFUND_CLOSED`: it was paid by hand. `REFUND_PAYOUT_UNKNOWN`: PayOS has no such payout, or not yet; it stays open.',
  });
}

export function ApiConfirmManualRefundDocs() {
  return applyDecorators(
    ApiPaymentRoute({
      summary: 'Confirm that a refund was paid by hand',
      description:
        'With the code of the bank and a picture of the transfer. Never after a payout was sent.',
      unavailable:
        '`ASSET_STORAGE_UNAVAILABLE`: the picture cannot be checked now. Nothing was changed.',
      conflicts: `${NOT_A_REFUND} \`REFUND_PAYOUT_SENT\`: PayOS may pay it. \`REFUND_CLOSED\`: it has succeeded or failed.`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`REFUND_EVIDENCE_NOT_USABLE`: not a private picture this Manager uploaded',
    }),
  );
}

export function ApiMarkPayoutFailedDocs() {
  return ApiPaymentRoute({
    summary: 'Give up a payout PayOS does not know',
    description:
      'Only seven days after it was sent, and PayOS is asked once more. Another refund can be opened then.',
    unavailable:
      '`PAYOUT_UNAVAILABLE`: PayOS does not answer. Nothing was changed.',
    conflicts: `${NOT_A_REFUND} \`REFUND_CLOSED\`. \`REFUND_PAYOUT_NOT_SENT\`. \`REFUND_TOO_EARLY\`: fewer than seven days. \`REFUND_PAYOUT_KNOWN\`: PayOS knows it; what it says was applied, read the payment again.`,
  });
}
