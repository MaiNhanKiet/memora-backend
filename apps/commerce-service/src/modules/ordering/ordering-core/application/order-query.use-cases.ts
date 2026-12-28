import { ProductionAuthorizationUseCases } from './production-authorization.use-cases';
import { readP1PaymentTiming } from '../domain/p1-payment-time';
import { resolveProductionWait } from '../domain/production-wait';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ADMIN_ORDER_ATTENTION_REASONS,
  ADMIN_ORDER_NEEDS_ACTIONS,
  ADMIN_ORDER_STAGE_CODES,
  GUEST_ORDER_SYNC_ERROR,
  type GetAdminOrderActionCountsResponse,
  type ListAdminOrderEventsRequest,
  type ListAdminOrderEventsResponse,
} from '@app/contracts';
import { isUUID } from 'class-validator';
import { adminOrderWork } from './admin-order-work';
import type {
  GetAdminOrderDetailsRequest,
  GetAdminOrderDetailsResponse,
  GetOrderByIdRequest,
  GetOrderByIdResponse,
  GetOrderPersonalizationContextRequest,
  GetOrderPersonalizationContextResponse,
  GetOrderTimelineRequest,
  GetOrderTimelineResponse,
  ListAdminOrdersRequest,
  ListAdminOrdersResponse,
  ListGuestIdentityOrdersRequest,
  ListOrdersRequest,
  ListOrdersResponse,
  TimelineEventItem,
} from '@app/contracts';
import {
  isFinalPaymentSatisfied,
  isPaidForProductionLock,
  resolveOrderNextPayment,
  resolveOrderStageGates,
} from './ordering-state';
import {
  mapAdminOrderDetail,
  mapAdminOrderSummary,
  mapOrderDetail,
  mapOrderSummary,
} from './ordering.mapper';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';
import {
  resolveOrderingActorId,
  validateOrderUuid,
  validateOrderingActor,
} from './ordering.validation';

@Injectable()
export class ListOrdersUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(request: ListOrdersRequest): Promise<ListOrdersResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);
    const page = Math.max(request.page || 1, 1);
    const limit = Math.min(Math.max(request.limit || 20, 1), 100);
    const skip = (page - 1) * limit;

    const { items, total } = await this.repository.listOrders(
      actorId,
      guestSessionId,
      request.status,
      skip,
      limit,
    );

    return {
      items: items.map((o) => mapOrderSummary(o)),
      total,
      page,
      limit,
    };
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Plan iam-guest-order-sync: the orders of the guest identity IAM matched to a
 * signed-in account still pending guest order sync. Read-only, scoped to that
 * one identity. The caller must be a USER without a customer identity: an
 * account that already has a primary has nothing pending.
 */
@Injectable()
export class ListGuestIdentityOrdersUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: ListGuestIdentityOrdersRequest,
  ): Promise<ListOrdersResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (actor.customerIdentityId !== undefined) {
      throw new ConflictException(GUEST_ORDER_SYNC_ERROR.NOT_PENDING);
    }
    const guestIdentityId = request.guestCustomerIdentityId?.trim();
    if (!guestIdentityId || !UUID_PATTERN.test(guestIdentityId)) {
      throw new BadRequestException('Guest customer identity id is invalid');
    }
    const page = Math.max(request.page || 1, 1);
    const limit = Math.min(Math.max(request.limit || 20, 1), 100);
    const { items, total } = await this.repository.listOrders(
      guestIdentityId,
      undefined,
      undefined,
      (page - 1) * limit,
      limit,
    );
    return {
      items: items.map((o) => mapOrderSummary(o)),
      total,
      page,
      limit,
    };
  }
}

@Injectable()
export class GetOrderByIdUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(request: GetOrderByIdRequest): Promise<GetOrderByIdResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const order = await this.repository.findOrderById(
      request.orderId,
      actorId,
      guestSessionId,
    );
    if (!order) {
      throw new NotFoundException('Order not found or access denied');
    }

    const payments = await this.repository.findOrderPayments(order.id);
    const nextPayment = resolveOrderNextPayment(order, payments);
    const productionWait = resolveProductionWait({
      paidForLock: isPaidForProductionLock(order, nextPayment),
      attentionReason: order.paymentAttentionReason,
      actionScheduled: order.paymentActionScheduled === true,
      retryCount: order.paymentActionRetryCount ?? 0,
    });
    return {
      ...mapOrderDetail(order),
      nextPayment:
        order.cancellationRequest &&
        ['PROCESSING', 'REFUND_PENDING'].includes(
          order.cancellationRequest.status,
        )
          ? undefined
          : nextPayment,
      finalPaymentSatisfied: isFinalPaymentSatisfied(order, payments),
      ...(productionWait ? { productionWait } : {}),
    };
  }
}

@Injectable()
export class GetOrderTimelineUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: GetOrderTimelineRequest,
  ): Promise<GetOrderTimelineResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const order = await this.repository.findOrderById(
      request.orderId,
      actorId,
      guestSessionId,
    );
    if (!order) {
      throw new NotFoundException('Order not found or access denied');
    }

    const events: TimelineEventItem[] = [
      {
        eventType: 'ORDER_CREATED',
        title: 'Tạo đơn hàng',
        description: `Đơn hàng ${order.orderNo} được khởi tạo thành công`,
        occurredAt: order.createdAt.toISOString(),
        status: 'COMPLETED',
        source: 'RECORDED',
      },
    ];

    if (order.privacyNoticeAcknowledgedAt) {
      events.push({
        eventType: 'PRE_P1_ACKNOWLEDGED',
        title: 'Xác nhận thông báo trước P1 & quy tắc cọc',
        description:
          'Khách hàng đã xác nhận điều khoản cá nhân hóa và hiểu rõ chính sách cọc P1',
        occurredAt: order.privacyNoticeAcknowledgedAt.toISOString(),
        status: 'COMPLETED',
        source: 'RECORDED',
      });
    }

    if (order.cancelledAt) {
      events.push({
        eventType: 'ORDER_CANCELLED',
        title: 'Đơn hàng bị hủy',
        description:
          order.cancellationReason || 'Đơn hàng đã được hủy theo yêu cầu',
        occurredAt: order.cancelledAt.toISOString(),
        status: 'CANCELLED',
        source: 'RECORDED',
      });
    }

    return {
      orderId: order.id,
      orderNo: order.orderNo,
      currentStatus: order.status,
      events,
      stageGates: resolveOrderStageGates(
        order.status,
        order.createdAt.toISOString(),
        order.ringItems.some(
          ({ personalizationPackage }) =>
            personalizationPackage === 'FINGERPRINT' ||
            personalizationPackage === 'SOUNDWAVE',
        ),
      ),
    };
  }
}

@Injectable()
export class ListAdminOrdersUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: ListAdminOrdersRequest,
  ): Promise<ListAdminOrdersResponse> {
    if (
      (request.needsAction &&
        !(ADMIN_ORDER_NEEDS_ACTIONS as readonly string[]).includes(
          request.needsAction,
        )) ||
      (request.attention &&
        !(ADMIN_ORDER_ATTENTION_REASONS as readonly string[]).includes(
          request.attention,
        )) ||
      (request.sort && !['createdAt', 'urgency'].includes(request.sort)) ||
      (request.stage &&
        !(ADMIN_ORDER_STAGE_CODES as readonly string[]).includes(request.stage))
    )
      throw new BadRequestException('Invalid order list filter');
    const { items, total, page, limit } = await this.repository.listAdminOrders(
      {
        page: request.page,
        limit: request.limit,
        status: request.status,
        search: request.search,
        dateFrom: request.dateFrom,
        dateTo: request.dateTo,
        orderIds: request.orderIds,
        needsAction: request.needsAction || undefined,
        attention: request.attention || undefined,
        cancellationRequested: request.cancellationRequested === true,
        sort: request.sort || undefined,
        stage: request.stage || undefined,
      },
    );

    return {
      items: items.map((o) => {
        const paidAmount = o.paidAmount ?? 0;
        return {
          ...mapAdminOrderSummary(o),
          ...(o.attentionReason && { attentionReason: o.attentionReason }),
          paidAmount,
          ...adminOrderWork({
            status: o.status,
            attentionReason: o.attentionReason,
            cancellationOpen: o.cancellationOpen === true,
            refundAwaitingConfirmation: o.refundAwaitingConfirmation === true,
            createdAt: o.createdAt,
            paidAmount,
            currentQuote: o.currentQuote,
          }),
        };
      }),
      total,
      page,
      limit,
    };
  }
}

@Injectable()
export class GetAdminOrderDetailsUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    private readonly production: ProductionAuthorizationUseCases,
  ) {}

  async execute(
    request: GetAdminOrderDetailsRequest,
  ): Promise<GetAdminOrderDetailsResponse> {
    const order = await this.repository.findAdminOrderById(request.orderId);
    if (!order) {
      throw new NotFoundException(`Order ${request.orderId} not found`);
    }
    const detail = mapAdminOrderDetail(order);
    const payments = await this.repository.findOrderPayments(order.id);
    const hasLateDeposit = payments.some(
      ({ metadataJson, status, paymentStage }) =>
        status === 'SUCCEEDED' &&
        paymentStage === 'DEPOSIT_P1' &&
        readP1PaymentTiming(metadataJson) === 'LATE',
    );
    const reason =
      order.paymentAttentionReason ??
      (hasLateDeposit ? 'P1_PAID_LATE' : undefined);
    if (
      reason === 'STOCK_UNAVAILABLE' ||
      order.status === 'AWAITING_FINAL_CONFIRMATION'
    ) {
      const stockShortages = await this.production.currentStockShortages(
        order.id,
      );
      if (reason === 'STOCK_UNAVAILABLE' || stockShortages.length) {
        detail.attentionReason = 'STOCK_UNAVAILABLE';
        detail.stockShortages = stockShortages;
        return detail;
      }
    }
    if (
      reason === 'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED' ||
      reason === 'P1_PAID_LATE' ||
      reason === 'P1_RECONCILIATION_REQUIRED' ||
      reason === 'PRODUCTION_LOCK_RETRY_EXHAUSTED'
    ) {
      detail.attentionReason = reason;
      detail.paymentAttentionTransactionIds = payments
        .filter((payment) => {
          if (
            payment.provider !== 'PAYOS' ||
            payment.transactionType !== 'PAYMENT'
          )
            return false;
          const timing = readP1PaymentTiming(payment.metadataJson);
          if (reason === 'P1_PAID_LATE') return timing === 'LATE';
          if (reason === 'P1_RECONCILIATION_REQUIRED') {
            return (
              payment.paymentStage === 'DEPOSIT_P1' &&
              ((payment.status === 'SUCCEEDED' &&
                (order.status === 'EXPIRED_UNPAID' ||
                  !timing ||
                  timing === 'UNVERIFIED')) ||
                payment.status === 'PENDING')
            );
          }
          return (
            payment.status === 'SUCCEEDED' &&
            timing !== 'LATE' &&
            timing !== 'UNVERIFIED'
          );
        })
        .map(({ id }) => id);
      return detail;
    }
    if (order.status !== 'AWAITING_P1') return detail;

    const nextPayment = resolveOrderNextPayment(order, payments);
    if (
      nextPayment?.stage === 'DEPOSIT_P1' &&
      nextPayment.amountDue === 0 &&
      nextPayment.paidAmount > 0
    ) {
      detail.attentionReason = 'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED';
    }
    return detail;
  }
}

@Injectable()
export class GetOrderPersonalizationContextUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: GetOrderPersonalizationContextRequest,
  ): Promise<GetOrderPersonalizationContextResponse> {
    const orderId = validateOrderUuid(request?.orderId);
    const order =
      await this.repository.findOrderPersonalizationContext(orderId);
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    return {
      orderId: order.id,
      ownerCustomerIdentityId: order.ownerCustomerIdentityId,
      status: order.status,
      p1Paid: order.p1Paid,
      sourcePlanMode: order.sourcePlanMode,
      ringItems: [...order.ringItems],
    };
  }
}

/** order-list-actions: the size of each Manager work queue (CALL_DELIVERY_DATE comes from the Gateway). */
@Injectable()
export class GetAdminOrderActionCountsUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(): Promise<GetAdminOrderActionCountsResponse> {
    const [counts, stages] = await Promise.all([
      this.repository.countAdminOrderActions(),
      this.repository.countAdminOrderStages(),
    ]);
    return {
      counts: ADMIN_ORDER_NEEDS_ACTIONS.map((code) => ({
        code,
        count: counts[code] ?? 0,
      })),
      stageCounts: ADMIN_ORDER_STAGE_CODES.map((code) => ({
        code,
        count: stages[code] ?? 0,
      })),
    };
  }
}

/** order-list-actions: the Commerce events of one order (Operations events are added by the Gateway). */
@Injectable()
export class ListAdminOrderEventsUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: ListAdminOrderEventsRequest,
  ): Promise<ListAdminOrderEventsResponse> {
    if (!isUUID(request.orderId))
      throw new BadRequestException('Invalid order id');
    const events = await this.repository.listAdminOrderEvents(
      request.orderId.toLowerCase(),
    );
    if (!events) throw new NotFoundException('Order not found');
    return { events };
  }
}
