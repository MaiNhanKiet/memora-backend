import type {
  DuplicateDesignDraftRequest,
  GetDesignDraftRequest,
  VerifiedActor,
} from '@app/contracts';

export function toGetDesignDraftGrpcRequest(
  actor: VerifiedActor,
  draftId: string,
): GetDesignDraftRequest {
  return {
    draftId,
    actor,
  };
}

export function toDuplicateDesignDraftGrpcRequest(
  actor: VerifiedActor,
  draftId: string,
  idempotencyKey?: string,
): DuplicateDesignDraftRequest {
  return {
    draftId,
    actor,
    idempotencyKey,
  };
}
