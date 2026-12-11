import { BadRequestException, Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
} from '@app/common';
import {
  PICKUP_HANDOVER_SERVICE_NAME,
  type CompletePickupHandoverRequest,
  type CreatePickupHandoverSessionRequest,
  type GetPickupHandoverSessionRequest,
  type GetPickupHandoverStatusRequest,
  type PickupHandoverServiceHandler,
  type VerifyPickupRecipientRequest,
  type SetPickupAppointmentRequest,
  type SetDeliveryAppointmentRequest,
  type IssueDeliveryQrReissueChallengeRequest,
  type ReissueDeliveryQrRequest,
  type RequestDeliveryChangeRequest,
  type DecideDeliveryChangeRequest,
  type ListPickupFollowUpsRequest,
  type ListPickupAppointmentsOnDateRequest,
  type ListUnclaimedCasesRequest,
  type ListPickupHandoverSessionsRequest,
  type DecideUnclaimedCaseRequest,
  type ListDeliveryChangesRequest,
  type RespondDeliveryWindowRequest,
  type ListDeliveryFollowUpsRequest,
  type RecordDeliveryFollowUpRequest,
  type ReportPickupExceptionRequest,
  type GetPickupExceptionRequest,
  type ListPickupExceptionsRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { UnclaimedCaseUseCases } from '../../appointments/application/unclaimed-case.use-cases';
import { PickupAppointmentUseCases } from '../../appointments/application/pickup-appointment.use-cases';
import { DeliveryAppointmentUseCases } from '../../appointments/application/delivery-appointment.use-cases';
import { DeliveryHandoverUseCases } from '../../delivery/application/delivery-handover.use-cases';
import { DeliveryChangeUseCases } from '../../appointments/application/delivery-change.use-cases';
import { PickupHandoverUseCases } from '../application/pickup-handover.use-cases';
import { PickupExceptionUseCases } from '../application/pickup-exception.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class PickupHandoverGrpcController implements PickupHandoverServiceHandler {
  constructor(
    private readonly useCases: PickupHandoverUseCases,
    private readonly appointments: PickupAppointmentUseCases,
    private readonly unclaimedCases: UnclaimedCaseUseCases,
    private readonly deliveryAppointments: DeliveryAppointmentUseCases,
    private readonly deliveryHandover: DeliveryHandoverUseCases,
    private readonly deliveryChanges: DeliveryChangeUseCases,
    private readonly pickupExceptions: PickupExceptionUseCases,
  ) {}

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ReportPickupException')
  reportPickupException(request: ReportPickupExceptionRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.pickupExceptions.report(request, staff.userId);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'GetPickupException')
  getPickupException(request: GetPickupExceptionRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.pickupExceptions.get(request);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ListPickupExceptions')
  listPickupExceptions(request: ListPickupExceptionsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.pickupExceptions.list(request);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'RequestDeliveryChange')
  requestDeliveryChange(request: RequestDeliveryChangeRequest) {
    const owner = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.deliveryChanges.request(request, owner);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'DecideDeliveryChange')
  decideDeliveryChange(request: DecideDeliveryChangeRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.deliveryChanges.decide(request, staff.userId);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ListDeliveryChanges')
  listDeliveryChanges(request: ListDeliveryChangesRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.deliveryChanges.list(request.orderId);
  }

  // Delivery and Store pickup share the reissue routes; the use case picks by fulfillment mode.
  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'IssueDeliveryQrReissueChallenge')
  issueDeliveryQrReissueChallenge(
    request: IssueDeliveryQrReissueChallengeRequest,
  ) {
    const owner = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.useCases.issueQrReissueChallenge(request, owner);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ReissueDeliveryQr')
  reissueDeliveryQr(request: ReissueDeliveryQrRequest) {
    const owner = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.useCases.reissueQr(request, owner);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'GetPickupHandoverSessionForStaff')
  getPickupHandoverSessionForStaff(request: GetPickupHandoverSessionRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.getForStaff(request.sessionId);
  }

  @GrpcMethod(
    PICKUP_HANDOVER_SERVICE_NAME,
    'ListPickupHandoverSessionsForStaff',
  )
  listPickupHandoverSessionsForStaff(
    request: ListPickupHandoverSessionsRequest,
  ) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.listForStaff(request.orderId);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ListDeliveryFollowUps')
  listDeliveryFollowUps(request: ListDeliveryFollowUpsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.deliveryAppointments.listFollowUps(request);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'RecordDeliveryFollowUp')
  recordDeliveryFollowUp(request: RecordDeliveryFollowUpRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.deliveryAppointments.recordFollowUp(request, staff.userId);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'RespondDeliveryWindow')
  respondDeliveryWindow(request: RespondDeliveryWindowRequest) {
    const identity = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.deliveryAppointments.respondToWindow(request, identity);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'SetOwnDeliveryAppointment')
  setOwnDeliveryAppointment(request: SetDeliveryAppointmentRequest) {
    const identity = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.deliveryAppointments.set(request, identity);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ListUnclaimedCases')
  listUnclaimedCases(request: ListUnclaimedCasesRequest) {
    return this.unclaimedCases.list(request);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'DecideUnclaimedCase')
  decideUnclaimedCase(request: DecideUnclaimedCaseRequest) {
    return this.unclaimedCases.decide(request);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ListPickupFollowUps')
  listPickupFollowUps(request: ListPickupFollowUpsRequest) {
    return this.appointments.listFollowUps(request.orderIds);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'ListPickupAppointmentsOnDate')
  listPickupAppointmentsOnDate(request: ListPickupAppointmentsOnDateRequest) {
    return this.appointments.listOnDate(request);
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'SetOwnPickupAppointment')
  setOwnPickupAppointment(request: SetPickupAppointmentRequest) {
    const customerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(request.actor),
    );
    return this.appointments.set(request, { customerIdentityId });
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'SetManagedPickupAppointment')
  setManagedPickupAppointment(request: SetPickupAppointmentRequest) {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    return this.appointments.set(request, { staffUserId: userId });
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'CreatePickupHandoverSession')
  createPickupHandoverSession(request: CreatePickupHandoverSessionRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    if (request.claimId) {
      throw new BadRequestException('Use the claim handback endpoint');
    }
    return this.useCases.create(
      request.orderId,
      request.expectedSessionId,
      request.reason,
    );
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'GetPickupHandoverSession')
  async getPickupHandoverSession(request: GetPickupHandoverSessionRequest) {
    const customerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(request.actor),
    );
    return (
      (await this.deliveryHandover.getBySession(
        request.sessionId,
        customerIdentityId,
      )) ?? this.useCases.get(request.sessionId, customerIdentityId)
    );
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'VerifyPickupRecipient')
  verifyPickupRecipient(request: VerifyPickupRecipientRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.verify(
      request.sessionId,
      request.qrToken,
      staff.userId,
    );
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'CompletePickupHandover')
  completePickupHandover(request: CompletePickupHandoverRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.useCases.complete(
      request.sessionId,
      request.ringItemIds,
      staff.userId,
      request.notes,
    );
  }

  @GrpcMethod(PICKUP_HANDOVER_SERVICE_NAME, 'GetPickupHandoverStatus')
  getPickupHandoverStatus(request: GetPickupHandoverStatusRequest) {
    const customerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(request.actor),
    );
    return this.useCases.getStatus(request.orderId, customerIdentityId);
  }
}
