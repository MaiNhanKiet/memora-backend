import type {
  CreateProductionLockRequest,
  ProductionLockProof,
  ProductionLockDetail,
  GetWorkOrderStartProofRequest,
  WorkOrderStartProof,
} from '@app/contracts';

export const PRODUCTION_LOCK_REPOSITORY = Symbol('PRODUCTION_LOCK_REPOSITORY');

export interface ProductionLockRepository {
  readActive(orderId: string): Promise<Omit<ProductionLockDetail, 'quoteId'>>;
  create(request: CreateProductionLockRequest): Promise<ProductionLockProof>;
  getWorkOrderStartProof(
    request: GetWorkOrderStartProofRequest,
  ): Promise<WorkOrderStartProof>;
}
