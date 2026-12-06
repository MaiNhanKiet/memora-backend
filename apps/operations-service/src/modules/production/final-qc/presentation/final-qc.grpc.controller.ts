import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  PRODUCTION_SERVICE_NAME,
  type ProductionServiceHandler,
  type ApplyFinalQcDispositionRequest,
  type ListFinalQcQueueRequest,
  type RecordFinalQcRequest,
  type CreateFinalQcEvidenceUploadsRequest,
  type ListAttemptFinalQcResultsRequest,
  type GetOrderFinalQcProofRequest,
  type ResolveProductionExceptionRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { FinalQcUseCases } from '../application/final-qc.use-cases';
import { WorkOrderManagementUseCases } from '../../work-orders/application/work-order-management.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class FinalQcGrpcController implements ProductionServiceHandler {
  constructor(
    private readonly useCases: FinalQcUseCases,
    private readonly workOrders: WorkOrderManagementUseCases,
  ) {}

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'ListFinalQcQueue')
  listFinalQcQueue(request: ListFinalQcQueueRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.queue(request);
  }

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'CreateFinalQcEvidenceUploads')
  createFinalQcEvidenceUploads(request: CreateFinalQcEvidenceUploadsRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.createEvidenceUploads(request, actor.userId);
  }

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'ListAttemptFinalQcResults')
  listAttemptFinalQcResults(request: ListAttemptFinalQcResultsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.listAttemptResults(request);
  }

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'RecordFinalQc')
  recordFinalQc(request: RecordFinalQcRequest) {
    const reviewer = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.record(request, reviewer.userId);
  }

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'ApplyFinalQcDisposition')
  applyFinalQcDisposition(request: ApplyFinalQcDispositionRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.applyDisposition(request, manager.userId);
  }

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'ResolveProductionException')
  resolveProductionException(request: ResolveProductionExceptionRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    if (request.decision === 'RESUME') {
      return this.workOrders.resume(request, manager.userId);
    }
    if (request.decision !== 'REMAKE')
      return this.useCases.resolveHandoverException(request, manager.userId);
    return this.useCases.resolveProductionException(request, manager.userId);
  }

  @GrpcMethod(PRODUCTION_SERVICE_NAME, 'GetOrderFinalQcProof')
  getOrderFinalQcProof(request: GetOrderFinalQcProofRequest) {
    return this.useCases.getProof(request);
  }
}
