import type { ClaimExecutionContext } from '@app/contracts';

export const CLAIM_MATERIAL_CONTEXT = Symbol('CLAIM_MATERIAL_CONTEXT');

export interface ClaimMaterialContext {
  verifyScrap(scope: {
    claimId: string;
    orderId: string;
    ringItemId: string;
    attemptId: string;
    ringItemVersionId: string;
    qcResultId: string;
  }): Promise<void>;
  verify(
    scope: {
      claimId: string;
      orderId: string;
      ringItemId: string;
      attemptId: string;
      ringItemVersionId?: string;
    },
    preparing: boolean,
  ): Promise<ClaimExecutionContext>;
}
