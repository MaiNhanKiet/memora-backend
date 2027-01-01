import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ORDER_CANCELLATION_SERVICE_NAME,
  ORDER_REASONS,
  ORDER_SHORTAGE_SERVICE_NAME,
  ORDERING_PACKAGE,
  SETTING_REASONS,
  SHORTAGE_STAFF_SERVICE_NAME,
  type MissingPart,
  type MissingRingPart,
  type OrderCancellationServiceClient,
  type OrderDetail,
  type OrderShortageServiceClient,
  type OrderStaffCancelRequest,
  type PaginatedGrpcResult,
  type ShortageAnswerRequest,
  type ShortageChoiceRequest,
  type ShortageListRequest,
  type ShortageRequest,
  type ShortageStaffServiceClient,
  type SubstituteListResponse,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const SHORTAGES_GRPC_CLIENT = 'SHORTAGES_GRPC_CLIENT';

/** A QR that is open is closed with a few calls to PayOS, each 5 s at most. */
const CANCEL_TIMEOUT_MS = 40_000;

export function shortagesGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: SHORTAGES_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: ORDERING_PACKAGE,
    protoFile: 'ordering/v1/shortage.proto',
    optional: true,
  });
}

/** Parts missing for paid orders, and the shop cancelling an order. */
@Injectable()
export class ShortagesGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private customer!: OrderShortageServiceClient;
  private staff!: ShortageStaffServiceClient;
  private cancellation!: OrderCancellationServiceClient;

  constructor(
    @Inject(SHORTAGES_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ORDER_REASONS.PAYMENT_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.customer = this.grpcClient.getService(ORDER_SHORTAGE_SERVICE_NAME);
    this.staff = this.grpcClient.getService(SHORTAGE_STAFF_SERVICE_NAME);
    this.cancellation = this.grpcClient.getService(
      ORDER_CANCELLATION_SERVICE_NAME,
    );
  }

  listSubstitutes(request: ShortageRequest): Promise<SubstituteListResponse> {
    return this.unary((metadata) =>
      this.customer.listSubstitutes(request, metadata),
    );
  }

  chooseForShortage(request: ShortageChoiceRequest): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.customer.chooseForShortage(request, metadata),
    );
  }

  listShortages(
    request: ShortageListRequest,
  ): Promise<PaginatedGrpcResult<MissingPart>> {
    return this.unary((metadata) =>
      this.staff.listShortages(request, metadata),
    );
  }

  answerShortage(request: ShortageAnswerRequest): Promise<MissingRingPart> {
    return this.unary((metadata) =>
      this.staff.answerShortage(request, metadata),
    );
  }

  cancelOrderByStaff(request: OrderStaffCancelRequest): Promise<OrderDetail> {
    return this.unary(
      (metadata) => this.cancellation.cancelOrderByStaff(request, metadata),
      CANCEL_TIMEOUT_MS,
    );
  }
}
