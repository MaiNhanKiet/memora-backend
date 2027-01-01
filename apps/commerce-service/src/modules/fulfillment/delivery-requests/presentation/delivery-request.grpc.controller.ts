import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  DELIVERY_REQUEST_SERVICE_NAME,
  type DeliveryProposalRespondRequest,
  type DeliveryProposeRequest,
  type DeliveryRequest,
  type DeliveryRequestCreateRequest,
  type DeliveryRequestListRequest,
  type DeliveryRequestRejectRequest,
  type DeliveryRequestServiceHandler,
  type ListedDeliveryRequest,
  type OwnDeliveryRequestRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CustomerRequestsUseCases } from '../application/customer-requests.use-cases';
import { StaffRequestsUseCases } from '../application/staff-requests.use-cases';

/** The other two methods of the service are in `same-day`. */
@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DeliveryRequestGrpcController implements Omit<
  DeliveryRequestServiceHandler,
  'getSameDayPlan' | 'decideSameDayRequests'
> {
  constructor(
    private readonly customers: CustomerRequestsUseCases,
    private readonly staff: StaffRequestsUseCases,
  ) {}

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'CreateDeliveryRequest')
  createDeliveryRequest(
    request: DeliveryRequestCreateRequest,
  ): Promise<DeliveryRequest> {
    return this.customers.create(request);
  }

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'CancelDeliveryRequest')
  cancelDeliveryRequest(
    request: OwnDeliveryRequestRequest,
  ): Promise<DeliveryRequest> {
    return this.customers.cancel(request);
  }

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'RespondDeliveryProposal')
  respondDeliveryProposal(
    request: DeliveryProposalRespondRequest,
  ): Promise<DeliveryRequest> {
    return this.customers.respond(request);
  }

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'ListDeliveryRequests')
  listDeliveryRequests(
    request: DeliveryRequestListRequest,
  ): Promise<PaginatedGrpcResult<ListedDeliveryRequest>> {
    return this.staff.list(request);
  }

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'ProposeDelivery')
  proposeDelivery(
    request: DeliveryProposeRequest,
  ): Promise<ListedDeliveryRequest> {
    return this.staff.propose(request);
  }

  @GrpcMethod(DELIVERY_REQUEST_SERVICE_NAME, 'RejectDeliveryRequest')
  rejectDeliveryRequest(
    request: DeliveryRequestRejectRequest,
  ): Promise<ListedDeliveryRequest> {
    return this.staff.reject(request);
  }
}
