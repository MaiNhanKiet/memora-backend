import { ConflictException } from '@nestjs/common';
import type {
  GetOrderProductionContextResponse,
  WorkOrderStartProof,
} from '@app/contracts';

export const PRODUCTION_AUTHORIZATION_REPOSITORY = Symbol(
  'PRODUCTION_AUTHORIZATION_REPOSITORY',
);

export interface AuthorizationCandidate extends GetOrderProductionContextResponse {
  invalidatedConfirmationIds: string[];
  paymentActionClaimId?: string;
}

export class CertifiedStoneReservationRequired extends ConflictException {
  constructor() {
    super('The confirmed certified stone reservation is not active');
  }
}

export class MilestoneEligibilityChanged extends ConflictException {
  constructor() {
    super('P2 is no longer eligible for production authorization');
  }
}

export interface ProductionAuthorizationRepository {
  getContext(orderId: string): Promise<AuthorizationCandidate>;
  getCandidate(
    orderId: string,
    confirmationId: string,
  ): Promise<AuthorizationCandidate>;
  getPaidMilestoneCandidate(
    orderId: string,
    claimId: string,
  ): Promise<AuthorizationCandidate | undefined>;
  authorize(
    orderId: string,
    candidate: AuthorizationCandidate,
  ): Promise<string>;
  markStarted(proof: WorkOrderStartProof): Promise<string>;
}
