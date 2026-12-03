import type {
  GetOrderProductionContextResponse,
  WorkOrderStartProof,
} from '@app/contracts';

export const PRODUCTION_AUTHORIZATION_REPOSITORY = Symbol(
  'PRODUCTION_AUTHORIZATION_REPOSITORY',
);

export interface AuthorizationCandidate extends GetOrderProductionContextResponse {
  invalidatedConfirmationIds: string[];
}

export interface ProductionAuthorizationRepository {
  getContext(orderId: string): Promise<AuthorizationCandidate>;
  getCandidate(
    orderId: string,
    confirmationId: string,
  ): Promise<AuthorizationCandidate>;
  authorize(
    orderId: string,
    candidate: AuthorizationCandidate,
  ): Promise<string>;
  markStarted(proof: WorkOrderStartProof): Promise<string>;
}
