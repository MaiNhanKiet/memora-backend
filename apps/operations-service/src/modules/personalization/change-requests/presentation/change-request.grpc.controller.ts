import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME,
  type ChangeRequest,
  type ChangeRequestServiceHandler,
  type CreateChangeRequestRequest,
  type DecideChangeRequestRequest,
  type ListChangeRequestsRequest,
  type ListChangeRequestsResponse,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import {
  CreateChangeRequestUseCase,
  DecideChangeRequestUseCase,
  ListChangeRequestsUseCase,
} from '../application/change-request.use-cases';

/** Thin gRPC adapter for design change requests (PERSO-023..025). */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ChangeRequestGrpcController implements ChangeRequestServiceHandler {
  constructor(
    private readonly createUseCase: CreateChangeRequestUseCase,
    private readonly listUseCase: ListChangeRequestsUseCase,
    private readonly decideUseCase: DecideChangeRequestUseCase,
  ) {}

  @GrpcMethod(
    PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME,
    'CreateChangeRequest',
  )
  createChangeRequest(
    request: CreateChangeRequestRequest,
  ): Promise<ChangeRequest> {
    return this.createUseCase.execute(request);
  }

  @GrpcMethod(PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME, 'ListChangeRequests')
  listChangeRequests(
    request: ListChangeRequestsRequest,
  ): Promise<ListChangeRequestsResponse> {
    return this.listUseCase.execute(request);
  }

  @GrpcMethod(
    PERSONALIZATION_CHANGE_REQUEST_SERVICE_NAME,
    'DecideChangeRequest',
  )
  decideChangeRequest(
    request: DecideChangeRequestRequest,
  ): Promise<ChangeRequest> {
    return this.decideUseCase.execute(request);
  }
}
