import type {
  CreateDesignShareLinkRequest,
  CreateDesignShareLinkResponse,
  DuplicateDesignDraftRequest,
  GetDesignDraftRequest,
  RevokeDesignShareLinkRequest,
  RevokeDesignShareLinkResponse,
  VerifiedActor,
} from '@app/contracts';
import type {
  CreateDesignShareLinkBodyDto,
  CreateDesignShareLinkResponseDto,
  RevokeDesignShareLinkResponseDto,
} from '../dto';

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

export function toCreateDesignShareLinkGrpcRequest(
  actor: VerifiedActor,
  draftId: string,
  body: CreateDesignShareLinkBodyDto,
): CreateDesignShareLinkRequest {
  return {
    draftId,
    expiresInDays: body.expiresInDays,
    actor,
  };
}

export function toCreateDesignShareLinkResponseDto(
  res: CreateDesignShareLinkResponse,
): CreateDesignShareLinkResponseDto {
  return {
    linkId: res.linkId,
    code: res.code,
    shareUrl: res.shareUrl || undefined,
    status: res.status,
    expiresAt: res.expiresAt,
  };
}

export function toRevokeDesignShareLinkGrpcRequest(
  actor: VerifiedActor,
  draftId: string,
  linkId: string,
  designCode = false,
): RevokeDesignShareLinkRequest {
  return {
    draftId,
    linkId,
    actor,
    designCode,
  };
}

export function toRevokeDesignShareLinkResponseDto(
  res: RevokeDesignShareLinkResponse,
): RevokeDesignShareLinkResponseDto {
  return {
    success: res.success,
    message: res.message,
  };
}
