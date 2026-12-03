import type {
  CreateProductionLockRequest,
  ProductionLockProof,
  GetWorkOrderStartProofRequest,
  WorkOrderStartProof,
} from '@app/contracts';

export const PRODUCTION_LOCK_REPOSITORY = Symbol('PRODUCTION_LOCK_REPOSITORY');

export interface ProductionLockRepository {
  create(request: CreateProductionLockRequest): Promise<ProductionLockProof>;
  getWorkOrderStartProof(
    request: GetWorkOrderStartProofRequest,
  ): Promise<WorkOrderStartProof>;
}
