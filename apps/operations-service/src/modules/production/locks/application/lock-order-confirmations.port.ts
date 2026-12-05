import type {
  FinalConfirmationDetail,
  GetProductionLockRequest,
} from '@app/contracts';

export const LOCK_ORDER_CONFIRMATIONS = Symbol('LOCK_ORDER_CONFIRMATIONS');

export interface LockOrderConfirmations {
  list(request: GetProductionLockRequest): Promise<FinalConfirmationDetail[]>;
}
