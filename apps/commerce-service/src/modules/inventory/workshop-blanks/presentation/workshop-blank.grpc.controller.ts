import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  WORKSHOP_BLANK_SERVICE_NAME,
  type PaginatedGrpcResult,
  type WorkshopBlank,
  type WorkshopBlankCancelRequest,
  type WorkshopBlankChangeRequest,
  type WorkshopBlankCheckRequest,
  type WorkshopBlankListRequest,
  type WorkshopBlankOrderRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { WorkshopBlanksUseCases } from '../application/workshop-blanks.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class WorkshopBlankGrpcController {
  constructor(private readonly blanks: WorkshopBlanksUseCases) {}

  @GrpcMethod(WORKSHOP_BLANK_SERVICE_NAME, 'ListWorkshopBlanks')
  listWorkshopBlanks(
    request: WorkshopBlankListRequest,
  ): Promise<PaginatedGrpcResult<WorkshopBlank>> {
    return this.blanks.list(request);
  }

  @GrpcMethod(WORKSHOP_BLANK_SERVICE_NAME, 'OrderWorkshopBlank')
  orderWorkshopBlank(
    request: WorkshopBlankOrderRequest,
  ): Promise<WorkshopBlank> {
    return this.blanks.order(request);
  }

  @GrpcMethod(WORKSHOP_BLANK_SERVICE_NAME, 'ChangeWorkshopBlank')
  changeWorkshopBlank(
    request: WorkshopBlankChangeRequest,
  ): Promise<WorkshopBlank> {
    return this.blanks.changeTerms(request);
  }

  @GrpcMethod(WORKSHOP_BLANK_SERVICE_NAME, 'CheckWorkshopBlank')
  checkWorkshopBlank(
    request: WorkshopBlankCheckRequest,
  ): Promise<WorkshopBlank> {
    return this.blanks.check(request);
  }

  @GrpcMethod(WORKSHOP_BLANK_SERVICE_NAME, 'CancelWorkshopBlank')
  cancelWorkshopBlank(
    request: WorkshopBlankCancelRequest,
  ): Promise<WorkshopBlank> {
    return this.blanks.cancel(request);
  }
}
