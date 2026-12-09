import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type CreateBusinessHolidayRequest,
  type DeleteBusinessHolidayRequest,
  type ListBusinessHolidaysRequest,
  type PauseClaimSlaRequest,
  type ResumeClaimSlaRequest,
  type UpdateClaimTargetCompletionRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { ClaimSlaUseCases } from '../application/claim-sla.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ClaimSlaGrpcController {
  constructor(private readonly sla: ClaimSlaUseCases) {}

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'PauseClaimSla')
  pause(request: PauseClaimSlaRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.sla.pause(request, manager.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ResumeClaimSla')
  resume(request: ResumeClaimSlaRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.sla.resume(request, manager.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'UpdateClaimTargetCompletion')
  updateTargetCompletion(request: UpdateClaimTargetCompletionRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.sla.updateTargetCompletion(request, manager.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListBusinessHolidays')
  listHolidays(request: ListBusinessHolidaysRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.sla.listHolidays(request);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'CreateBusinessHoliday')
  createHoliday(request: CreateBusinessHolidayRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.sla.createHoliday(request, manager.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'DeleteBusinessHoliday')
  deleteHoliday(request: DeleteBusinessHolidayRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.sla.deleteHoliday(request);
  }
}
