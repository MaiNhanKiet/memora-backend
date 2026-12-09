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

export interface LockStockShortage {
  templateVariantId?: string;
  gemstoneOptionIds: string[];
}

/** Ring blanks or ordinary gemstones are short, so the Production Lock is not created. */
export class StockUnavailableForLock extends ConflictException {
  constructor(readonly shortages: LockStockShortage[]) {
    super('STOCK_UNAVAILABLE');
  }
}

export class ProductionLockNotApplicable extends ConflictException {
  constructor() {
    super('PRODUCTION_LOCK_NOT_APPLICABLE');
  }
}

export class ProductionLockRetryInProgress extends ConflictException {
  constructor() {
    super('PRODUCTION_LOCK_RETRY_IN_PROGRESS');
  }
}

/** What a Manager retry may do with the order right now. */
export type LockRetryClaim =
  | { kind: 'LOCKED'; status: string }
  | { kind: 'CONFIRMATION'; status: string; confirmationId: string }
  | {
      kind: 'MILESTONE';
      status: 'AWAITING_P1' | 'AWAITING_P2';
      claimId: string;
    };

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
  /** Stock still free for this order's rings, ignoring unpaid and counted orders (L1). */
  findLockStockShortages(
    orderId: string,
    candidate: AuthorizationCandidate,
  ): Promise<LockStockShortage[]>;
  /** Claims the payment action for a Manager retry; rolls back when no lock is applicable. */
  claimLockRetry(orderId: string): Promise<LockRetryClaim>;
  authorize(
    orderId: string,
    candidate: AuthorizationCandidate,
  ): Promise<string>;
  markStarted(proof: WorkOrderStartProof): Promise<string>;
}
