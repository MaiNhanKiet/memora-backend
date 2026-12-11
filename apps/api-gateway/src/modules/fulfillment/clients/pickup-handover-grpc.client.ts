import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  PICKUP_HANDOVER_SERVICE_NAME,
  FULFILLMENT_SERVICE_NAME,
  type FulfillmentServiceClient,
  type PickupHandoverServiceClient,
  type CreatePickupHandoverSessionRequest,
  type GetPickupHandoverSessionRequest,
  type VerifyPickupRecipientRequest,
  type CompletePickupHandoverRequest,
  type GetPickupHandoverStatusRequest,
  type SetPickupAppointmentRequest,
  type ListPickupAppointmentsOnDateRequest,
  type SetDeliveryAppointmentRequest,
  type ListDeliveryFollowUpsRequest,
  type RecordDeliveryFollowUpRequest,
  type ListUnclaimedCasesRequest,
  type ListPickupHandoverSessionsRequest,
  type DecideUnclaimedCaseRequest,
  type IssueDeliveryQrReissueChallengeRequest,
  type ReissueDeliveryQrRequest,
  type RequestDeliveryChangeRequest,
  type DecideDeliveryChangeRequest,
  type ListDeliveryChangesRequest,
  type RespondDeliveryWindowRequest,
  type ReportPickupExceptionRequest,
  type GetPickupExceptionRequest,
  type ListPickupExceptionsRequest,
  type ListPickupExceptionsResponse,
  type PickupException,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const PICKUP_HANDOVER_GRPC_CLIENT = 'PICKUP_HANDOVER_GRPC_CLIENT';

@Injectable()
export class PickupHandoverGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private service!: PickupHandoverServiceClient;
  private fulfillment!: FulfillmentServiceClient;

  constructor(
    config: ConfigService,
    @Inject(PICKUP_HANDOVER_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<PickupHandoverServiceClient>(
      PICKUP_HANDOVER_SERVICE_NAME,
    );
    this.fulfillment = this.client.getService<FulfillmentServiceClient>(
      FULFILLMENT_SERVICE_NAME,
    );
  }

  /** order-list-actions: Operations milestones of one order (staff history). */
  listOrderOperationsEvents(orderId: string) {
    return this.unary((metadata) =>
      this.fulfillment.listOrderOperationsEvents({ orderId }, metadata),
    );
  }

  listPickupDay(request: ListPickupAppointmentsOnDateRequest) {
    return this.unary((metadata) =>
      this.service.listPickupAppointmentsOnDate(request, metadata),
    );
  }

  listFollowUps(orderIds: string[]) {
    return this.unary((metadata) =>
      this.service.listPickupFollowUps({ orderIds }, metadata),
    );
  }

  async listDeliveryFollowUps(request: ListDeliveryFollowUpsRequest) {
    const result = await this.unary((metadata) =>
      this.service.listDeliveryFollowUps(request, metadata),
    );
    return result.items ?? [];
  }

  listUnclaimedCases(request: ListUnclaimedCasesRequest) {
    return this.unary((metadata) =>
      this.service.listUnclaimedCases(request, metadata),
    );
  }

  decideUnclaimedCase(request: DecideUnclaimedCaseRequest) {
    return this.unary((metadata) =>
      this.service.decideUnclaimedCase(request, metadata),
    );
  }

  recordDeliveryFollowUp(request: RecordDeliveryFollowUpRequest) {
    return this.unary((metadata) =>
      this.service.recordDeliveryFollowUp(request, metadata),
    );
  }

  issueDeliveryQrReissueChallenge(
    request: IssueDeliveryQrReissueChallengeRequest,
  ) {
    return this.unary((metadata) =>
      this.service.issueDeliveryQrReissueChallenge(request, metadata),
    );
  }

  reissueDeliveryQr(request: ReissueDeliveryQrRequest) {
    return this.unary((metadata) =>
      this.service.reissueDeliveryQr(request, metadata),
    );
  }

  requestDeliveryChange(request: RequestDeliveryChangeRequest) {
    return this.unary((metadata) =>
      this.service.requestDeliveryChange(request, metadata),
    );
  }

  respondDeliveryWindow(request: RespondDeliveryWindowRequest) {
    return this.unary((metadata) =>
      this.service.respondDeliveryWindow(request, metadata),
    );
  }

  async listDeliveryChanges(request: ListDeliveryChangesRequest) {
    const result = await this.unary((metadata) =>
      this.service.listDeliveryChanges(request, metadata),
    );
    return { items: result.items ?? [] };
  }

  getPickupHandoverSessionForStaff(request: GetPickupHandoverSessionRequest) {
    return this.unary((metadata) =>
      this.service.getPickupHandoverSessionForStaff(request, metadata),
    );
  }

  async listPickupHandoverSessionsForStaff(
    request: ListPickupHandoverSessionsRequest,
  ) {
    const result = await this.unary((metadata) =>
      this.service.listPickupHandoverSessionsForStaff(request, metadata),
    );
    return { items: result.items ?? [] };
  }

  decideDeliveryChange(request: DecideDeliveryChangeRequest) {
    return this.unary((metadata) =>
      this.service.decideDeliveryChange(request, metadata),
    );
  }

  setOwnPickupAppointment(request: SetPickupAppointmentRequest) {
    return this.unary((metadata) =>
      this.service.setOwnPickupAppointment(request, metadata),
    );
  }

  setOwnDeliveryAppointment(request: SetDeliveryAppointmentRequest) {
    return this.unary((metadata) =>
      this.service.setOwnDeliveryAppointment(request, metadata),
    );
  }

  setManagedPickupAppointment(request: SetPickupAppointmentRequest) {
    return this.unary((metadata) =>
      this.service.setManagedPickupAppointment(request, metadata),
    );
  }

  createPickupHandoverSession(request: CreatePickupHandoverSessionRequest) {
    return this.unary((metadata) =>
      this.service.createPickupHandoverSession(request, metadata),
    );
  }

  getPickupHandoverSession(request: GetPickupHandoverSessionRequest) {
    return this.unary((metadata) =>
      this.service.getPickupHandoverSession(request, metadata),
    );
  }

  verifyPickupRecipient(request: VerifyPickupRecipientRequest) {
    return this.unary((metadata) =>
      this.service.verifyPickupRecipient(request, metadata),
    );
  }

  completePickupHandover(request: CompletePickupHandoverRequest) {
    return this.unary((metadata) =>
      this.service.completePickupHandover(request, metadata),
    );
  }

  getPickupHandoverStatus(request: GetPickupHandoverStatusRequest) {
    return this.unary((metadata) =>
      this.service.getPickupHandoverStatus(request, metadata),
    );
  }

  async reportPickupException(request: ReportPickupExceptionRequest) {
    return this.toPickupException(
      await this.unary((metadata) =>
        this.service.reportPickupException(request, metadata),
      ),
    );
  }

  async getPickupException(request: GetPickupExceptionRequest) {
    return this.toPickupException(
      await this.unary((metadata) =>
        this.service.getPickupException(request, metadata),
      ),
    );
  }

  async listPickupExceptions(
    request: ListPickupExceptionsRequest,
  ): Promise<ListPickupExceptionsResponse> {
    const result = await this.unary((metadata) =>
      this.service.listPickupExceptions(request, metadata),
    );
    return {
      items: (result.items ?? []).map((item) => this.toPickupException(item)),
    };
  }

  /** proto3 drops empty repeated fields. */
  private toPickupException(result: PickupException): PickupException {
    return {
      ...result,
      ringItemIds: result.ringItemIds ?? [],
      productionExceptionIds: result.productionExceptionIds ?? [],
      revokedSessionIds: result.revokedSessionIds ?? [],
      hasEvidence: result.hasEvidence ?? false,
    };
  }
}
