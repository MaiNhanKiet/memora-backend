import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import type {
  AuthorizeClaimQuoteAccessRequest,
  ClaimExecutionContext,
  ClaimQuoteAction,
  GetReturnReceiptForRefundResponse,
  VerifiedActor,
} from '@app/contracts';

export const OPERATIONS_CLAIM_ACCESS = Symbol('OPERATIONS_CLAIM_ACCESS');

export interface OperationsClaimAccess {
  getExecutionContext(claimId: string): Promise<ClaimExecutionContext>;
  authorize(request: AuthorizeClaimQuoteAccessRequest): Promise<boolean>;
  getReturnReceipt(claimId: string): Promise<GetReturnReceiptForRefundResponse>;
}

export async function requireClaimQuoteAccess(
  access: OperationsClaimAccess,
  claimId: string,
  actor: VerifiedActor,
  action: ClaimQuoteAction,
): Promise<string> {
  if (!isUUID(claimId))
    throw new BadRequestException('Claim ID must be a UUID');
  const identity = requireCustomerIdentity(parseVerifiedActor(actor));
  if (!(await access.authorize({ claimId, actor, action }))) {
    throw new NotFoundException('Claim not found');
  }
  return identity;
}

export async function requirePaidClaimDecision(
  access: OperationsClaimAccess,
  claimId: string,
): Promise<string> {
  const claim = await access.getExecutionContext(claimId);
  if (
    claim.claimId !== claimId ||
    claim.status !== 'RESOLUTION_IN_PROGRESS' ||
    claim.processingStatus !== 'WAITING_SERVICE_QUOTE' ||
    claim.decisionCode !== 'PAID_MAINTENANCE_APPROVED' ||
    !claim.decisionEventId
  ) {
    throw new ConflictException(
      'The claim no longer authorizes the service quote',
    );
  }
  return claim.decisionEventId;
}
