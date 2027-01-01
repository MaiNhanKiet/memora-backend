import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ADDRESS_LOOKUP_UNAVAILABLE,
  DELIVERY_REASONS,
  DELIVERY_REQUEST_SERVICE_NAME,
  FULFILLMENT_PACKAGE,
  ORDER_REASONS,
  SETTING_REASONS,
  WORK_ORDER_REASONS,
  type DeliveryProposalRespondRequest,
  type DeliveryProposeRequest,
  type DeliveryRequest,
  type DeliveryRequestCreateRequest,
  type DeliveryRequestListRequest,
  type DeliveryRequestRejectRequest,
  type DeliveryRequestServiceClient,
  type ListedDeliveryRequest,
  type OwnDeliveryRequestRequest,
  type PaginatedGrpcResult,
  type SameDayDecideRequest,
  type SameDayDecision,
  type SameDayPlan,
  type SameDayPlanRequest,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const DELIVERY_REQUESTS_GRPC_CLIENT = 'DELIVERY_REQUESTS_GRPC_CLIENT';

/** Settings, IAM, VietMap and OSRM are asked, and others who plan at the same time are waited for. */
const PLANNING_TIMEOUT_MS = 15_000;
/** Also a few calls to PayOS, each 5 s at most. */
const PAYMENT_TIMEOUT_MS = 40_000;
/** Every set of ten requests in an afternoon of seventy stops takes about 12 s, and OSRM is asked before. */
const SAME_DAY_TIMEOUT_MS = 40_000;

export function deliveryRequestsGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: DELIVERY_REQUESTS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: FULFILLMENT_PACKAGE,
    protoFile: 'fulfillment/v1/delivery-request.proto',
    optional: true,
  });
}

/** What customers ask the store for about a delivery, and what the store answers. */
@Injectable()
export class DeliveryRequestsGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private requests!: DeliveryRequestServiceClient;

  constructor(
    @Inject(DELIVERY_REQUESTS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ADDRESS_LOOKUP_UNAVAILABLE,
        DELIVERY_REASONS.ROUTE_UNAVAILABLE,
        ORDER_REASONS.PAYMENT_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
        WORK_ORDER_REASONS.STAFF_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.requests = this.grpcClient.getService(DELIVERY_REQUEST_SERVICE_NAME);
  }

  create(request: DeliveryRequestCreateRequest): Promise<DeliveryRequest> {
    return this.unary(
      (metadata) => this.requests.createDeliveryRequest(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  cancel(request: OwnDeliveryRequestRequest): Promise<DeliveryRequest> {
    return this.unary((metadata) =>
      this.requests.cancelDeliveryRequest(request, metadata),
    );
  }

  respond(request: DeliveryProposalRespondRequest): Promise<DeliveryRequest> {
    return this.unary(
      (metadata) => this.requests.respondDeliveryProposal(request, metadata),
      PAYMENT_TIMEOUT_MS,
    );
  }

  list(
    request: DeliveryRequestListRequest,
  ): Promise<PaginatedGrpcResult<ListedDeliveryRequest>> {
    return this.unary(
      (metadata) => this.requests.listDeliveryRequests(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  propose(request: DeliveryProposeRequest): Promise<ListedDeliveryRequest> {
    return this.unary(
      (metadata) => this.requests.proposeDelivery(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  reject(
    request: DeliveryRequestRejectRequest,
  ): Promise<ListedDeliveryRequest> {
    return this.unary(
      (metadata) => this.requests.rejectDeliveryRequest(request, metadata),
      PLANNING_TIMEOUT_MS,
    );
  }

  sameDayPlan(request: SameDayPlanRequest): Promise<SameDayPlan> {
    return this.unary(
      (metadata) => this.requests.getSameDayPlan(request, metadata),
      SAME_DAY_TIMEOUT_MS,
    );
  }

  decideSameDay(request: SameDayDecideRequest): Promise<SameDayDecision> {
    return this.unary(
      (metadata) => this.requests.decideSameDayRequests(request, metadata),
      SAME_DAY_TIMEOUT_MS,
    );
  }
}
