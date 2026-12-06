import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PRODUCTION_LOCK_SERVICE_NAME,
  type CreateProductionLockRequest,
  type GetWorkOrderStartProofRequest,
  type GetProductionLockRequest,
  type ProductionLockServiceHandler,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import {
  ProductionLockUseCases,
  ReadProductionLockUseCase,
} from '../application/production-lock.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ProductionLockGrpcController implements ProductionLockServiceHandler {
  constructor(
    private readonly productionLocks: ProductionLockUseCases,
    private readonly readLock: ReadProductionLockUseCase,
  ) {}

  @GrpcMethod(PRODUCTION_LOCK_SERVICE_NAME, 'GetProductionLock')
  getProductionLock(request: GetProductionLockRequest) {
    return this.readLock.execute(request);
  }

  @GrpcMethod(PRODUCTION_LOCK_SERVICE_NAME, 'CreateProductionLock')
  createProductionLock(request: CreateProductionLockRequest) {
    return this.productionLocks.create(request);
  }

  @GrpcMethod(PRODUCTION_LOCK_SERVICE_NAME, 'GetWorkOrderStartProof')
  getWorkOrderStartProof(request: GetWorkOrderStartProofRequest) {
    return this.productionLocks.getWorkOrderStartProof(request);
  }
}
