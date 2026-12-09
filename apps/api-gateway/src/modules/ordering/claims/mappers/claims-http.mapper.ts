import type {
  AcceptServiceQuoteRequest,
  CreateClaimPaymentLinkRequest,
  ListClaimPaymentsRequest,
  ListClaimPaymentsResponse,
  ListClaimQuotesRequest,
  VerifiedActor,
} from '@app/contracts';
import type {
  CreateClaimPaymentLinkBodyDto,
  ListClaimPaymentsResponseDto,
} from '../dto';

export function toListClaimPaymentsGrpcRequest(
  claimId: string,
  actor: VerifiedActor,
): ListClaimPaymentsRequest {
  return { claimId, actor };
}

/** gRPC leaves unset optional strings empty; the HTTP body omits them. */
export function toListClaimPaymentsResponseDto(
  response: ListClaimPaymentsResponse,
): ListClaimPaymentsResponseDto {
  return {
    payments: response.payments.map((payment) => ({
      transactionId: payment.transactionId,
      quoteId: payment.quoteId,
      status: payment.status,
      amount: payment.amount,
      createdAt: payment.createdAt,
      ...(payment.expiresAt ? { expiresAt: payment.expiresAt } : {}),
      ...(payment.paidAt ? { paidAt: payment.paidAt } : {}),
      ...(payment.checkoutUrl ? { checkoutUrl: payment.checkoutUrl } : {}),
    })),
  };
}

export function toListClaimQuotesGrpcRequest(
  claimId: string,
  actor: VerifiedActor,
): ListClaimQuotesRequest {
  return { claimId, actor };
}

export function toAcceptServiceQuoteGrpcRequest(
  claimId: string,
  quoteId: string,
  actor: VerifiedActor,
): AcceptServiceQuoteRequest {
  return { claimId, quoteId, actor };
}

export function toCreateClaimPaymentLinkGrpcRequest(
  claimId: string,
  body: CreateClaimPaymentLinkBodyDto,
  actor: VerifiedActor,
): CreateClaimPaymentLinkRequest {
  return {
    claimId,
    expectedQuoteId: body.expectedQuoteId,
    ...(body.expectedAmountDue !== undefined
      ? { expectedAmountDue: body.expectedAmountDue }
      : {}),
    returnUrl: body.returnUrl,
    cancelUrl: body.cancelUrl,
    actor,
  };
}
