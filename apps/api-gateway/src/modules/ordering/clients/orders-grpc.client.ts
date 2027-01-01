import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ADDRESS_LOOKUP_UNAVAILABLE,
  ASSET_REASONS,
  ENGRAVING_REASONS,
  ORDER_PAYMENT_SERVICE_NAME,
  ORDER_REASONS,
  ORDER_SERVICE_NAME,
  ORDER_STAFF_SERVICE_NAME,
  ORDERING_PACKAGE,
  SETTING_REASONS,
  type DepositOpenRequest,
  type DepositPayment,
  type OrderActionCounts,
  type OrderCancelRequest,
  type OrderDetail,
  type OrderEngravingDropRequest,
  type OrderEventListResponse,
  type OrderFulfillmentRequest,
  type DeliveryFailureResolveRequest,
  type OrderHandoverRequest,
  type OrderPickupCode,
  type OrderPickupCodeCheckRequest,
  type OrderListItem,
  type OrderListRequest,
  type OrderPayment,
  type OrderPaymentListResponse,
  type OrderPaymentRequest,
  type OrderPaymentServiceClient,
  type OrderPlaceRequest,
  type OrderPreview,
  type OrderPreviewRequest,
  type OrderRequest,
  type OrderRing,
  type OrderRingRequest,
  type OrderRingsRefuseRequest,
  type OrderServiceClient,
  type OrderStaffListRequest,
  type OrderStaffRequest,
  type OrderStaffServiceClient,
  type OrderStageCounts,
  type OrderTimeline,
  type PaginatedGrpcResult,
  type PayosNoticeRequest,
  type PayosNoticeResponse,
  type PlacedOrder,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const ORDERS_GRPC_CLIENT = 'ORDERS_GRPC_CLIENT';

/** Every sound wave of the order is drawn, one after the other; an order also stores them. */
const CHECKOUT_TIMEOUT_MS = 60_000;
/** A few calls to PayOS, each 5 s at most, and the files of a cancelled order. */
const PAYMENT_TIMEOUT_MS = 40_000;
/** Up to three calls to Experience, each 5 s at most, before the ring is shown. */
const MEMORY_TIMEOUT_MS = 20_000;

export function ordersGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: ORDERS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: ORDERING_PACKAGE,
    protoFile: 'ordering/v1/ordering.proto',
    optional: true,
  });
}

/** The orders. */
@Injectable()
export class OrdersGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private orders!: OrderServiceClient;
  private payments!: OrderPaymentServiceClient;
  private staff!: OrderStaffServiceClient;

  constructor(
    @Inject(ORDERS_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        ORDER_REASONS.PAYMENT_UNAVAILABLE,
        ORDER_REASONS.ROUTING_UNAVAILABLE,
        ADDRESS_LOOKUP_UNAVAILABLE,
        SETTING_REASONS.UNAVAILABLE,
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      ],
      unprocessableReasons: [
        ENGRAVING_REASONS.SEGMENT_OUT_OF_RANGE,
        ENGRAVING_REASONS.AUDIO_SILENT,
      ],
    });
  }

  onModuleInit(): void {
    this.orders = this.grpcClient.getService(ORDER_SERVICE_NAME);
    this.payments = this.grpcClient.getService(ORDER_PAYMENT_SERVICE_NAME);
    this.staff = this.grpcClient.getService(ORDER_STAFF_SERVICE_NAME);
  }

  previewOrder(request: OrderPreviewRequest): Promise<OrderPreview> {
    return this.unary(
      (metadata) => this.orders.previewOrder(request, metadata),
      CHECKOUT_TIMEOUT_MS,
    );
  }

  placeOrder(request: OrderPlaceRequest): Promise<PlacedOrder> {
    return this.unary(
      (metadata) => this.orders.placeOrder(request, metadata),
      CHECKOUT_TIMEOUT_MS,
    );
  }

  listOrders(
    request: OrderListRequest,
  ): Promise<PaginatedGrpcResult<OrderListItem>> {
    return this.unary((metadata) => this.orders.listOrders(request, metadata));
  }

  getOrder(request: OrderRequest): Promise<OrderDetail> {
    return this.unary((metadata) => this.orders.getOrder(request, metadata));
  }

  getOrderTimeline(request: OrderRequest): Promise<OrderTimeline> {
    return this.unary((metadata) =>
      this.orders.getOrderTimeline(request, metadata),
    );
  }

  getOrderRing(request: OrderRingRequest): Promise<OrderRing> {
    return this.unary((metadata) =>
      this.orders.getOrderRing(request, metadata),
    );
  }

  cancelOrder(request: OrderCancelRequest): Promise<OrderDetail> {
    return this.unary(
      (metadata) => this.orders.cancelOrder(request, metadata),
      PAYMENT_TIMEOUT_MS,
    );
  }

  changeFulfillment(request: OrderFulfillmentRequest): Promise<OrderDetail> {
    return this.unary(
      (metadata) => this.orders.changeFulfillment(request, metadata),
      PAYMENT_TIMEOUT_MS,
    );
  }

  getOrderPickupCode(request: OrderRequest): Promise<OrderPickupCode> {
    return this.unary((metadata) =>
      this.orders.getOrderPickupCode(request, metadata),
    );
  }

  renewOrderPickupCode(request: OrderRequest): Promise<OrderPickupCode> {
    return this.unary((metadata) =>
      this.orders.renewOrderPickupCode(request, metadata),
    );
  }

  enableRingMemory(request: OrderRingRequest): Promise<OrderRing> {
    return this.unary(
      (metadata) => this.orders.enableRingMemory(request, metadata),
      MEMORY_TIMEOUT_MS,
    );
  }

  openDeposit(request: DepositOpenRequest): Promise<DepositPayment> {
    return this.unary(
      (metadata) => this.payments.openDeposit(request, metadata),
      PAYMENT_TIMEOUT_MS,
    );
  }

  openBalance(request: DepositOpenRequest): Promise<DepositPayment> {
    return this.unary(
      (metadata) => this.payments.openBalance(request, metadata),
      PAYMENT_TIMEOUT_MS,
    );
  }

  listOrderPayments(request: OrderRequest): Promise<OrderPaymentListResponse> {
    return this.unary((metadata) =>
      this.payments.listOrderPayments(request, metadata),
    );
  }

  getOrderPayment(request: OrderPaymentRequest): Promise<OrderPayment> {
    return this.unary((metadata) =>
      this.payments.getOrderPayment(request, metadata),
    );
  }

  handlePayosWebhook(
    request: PayosNoticeRequest,
  ): Promise<PayosNoticeResponse> {
    return this.unary((metadata) =>
      this.payments.handlePayosWebhook(request, metadata),
    );
  }

  listStaffOrders(
    request: OrderStaffListRequest,
  ): Promise<PaginatedGrpcResult<OrderListItem>> {
    return this.unary((metadata) =>
      this.staff.listStaffOrders(request, metadata),
    );
  }

  getOrderStageCounts(): Promise<OrderStageCounts> {
    return this.unary((metadata) =>
      this.staff.getOrderStageCounts({}, metadata),
    );
  }

  getOrderActionCounts(): Promise<OrderActionCounts> {
    return this.unary((metadata) =>
      this.staff.getOrderActionCounts({}, metadata),
    );
  }

  getStaffOrder(request: OrderStaffRequest): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.staff.getStaffOrder(request, metadata),
    );
  }

  listOrderEvents(request: OrderStaffRequest): Promise<OrderEventListResponse> {
    return this.unary((metadata) =>
      this.staff.listOrderEvents(request, metadata),
    );
  }

  handOverOrder(request: OrderHandoverRequest): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.staff.handOverOrder(request, metadata),
    );
  }

  checkOrderPickupCode(
    request: OrderPickupCodeCheckRequest,
  ): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.staff.checkOrderPickupCode(request, metadata),
    );
  }

  refuseOrderRings(request: OrderRingsRefuseRequest): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.staff.refuseOrderRings(request, metadata),
    );
  }

  resolveDeliveryFailure(
    request: DeliveryFailureResolveRequest,
  ): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.staff.resolveDeliveryFailure(request, metadata),
    );
  }

  dropOrderEngraving(request: OrderEngravingDropRequest): Promise<OrderDetail> {
    return this.unary((metadata) =>
      this.staff.dropOrderEngraving(request, metadata),
    );
  }
}
