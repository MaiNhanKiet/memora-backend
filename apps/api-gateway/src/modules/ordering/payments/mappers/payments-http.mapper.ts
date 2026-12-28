import type {
  CreateRefundRequestMessage,
  ReconcilePaymentTransactionRequest,
  VerifiedActor,
} from '@app/contracts';
import type { CreateRefundRequestBodyDto } from '../dto';

export function toCreateRefundRequestGrpcRequest(
  transactionId: string,
  body: CreateRefundRequestBodyDto,
  actor: VerifiedActor,
): CreateRefundRequestMessage {
  return {
    transactionId,
    refundAmount: body.refundAmount,
    reason: body.reason,
    notes: body.notes,
    claimId: body.claimId,
    refundDestinationTransactionId: body.refundDestinationTransactionId,
    refundDestinationNote: body.refundDestinationNote,
    actor,
  };
}

export function toReconcilePaymentTransactionGrpcRequest(
  transactionId: string,
  actor: VerifiedActor,
): ReconcilePaymentTransactionRequest {
  return {
    transactionId,
    actor,
  };
}
