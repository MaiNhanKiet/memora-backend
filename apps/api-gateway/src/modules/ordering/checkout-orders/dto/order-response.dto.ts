import type {
  DeliveryPickupFallbackReason,
  OrderPaymentAttentionReason,
} from '@app/contracts';
import {
  ADMIN_ORDER_ATTENTION_REASONS,
  ADMIN_ORDER_NEXT_ACTIONS,
  DELIVERY_PICKUP_FALLBACK_REASONS,
} from '@app/contracts';
import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';

import { PickupFollowUpDto } from '../../order-management/dto/pickup-follow-up.dto';
import { OrderCancellationSummaryDto } from '../../order-management/dto/order-cancellation.dto';
import { DeliveryFollowUpDto } from '../../order-management/dto/delivery-follow-up.dto';

export class AdminOrderDeadlineDto {
  @ApiProperty({
    enum: ['P1_DUE', 'FINAL_QUOTE_EXPIRES'],
    description:
      'P1_DUE: end of the P1 payment window; FINAL_QUOTE_EXPIRES: Final Quote valid until',
  })
  kind!: string;

  @ApiProperty({ format: 'date-time' })
  at!: string;
}

export class FulfillmentModeChangeDto {
  @ApiProperty({
    example: 'DELIVERY',
    description: 'The fulfillment mode before the order moved to Store pickup.',
  })
  originalMode!: string;

  @ApiProperty({ example: '2026-12-10T10:00:00.000Z' })
  changedAt!: string;

  @ApiProperty({
    enum: DELIVERY_PICKUP_FALLBACK_REASONS,
    example: 'DELIVERY_ATTEMPTS_EXHAUSTED',
    description:
      'DELIVERY_ATTEMPTS_EXHAUSTED: two counted failed home deliveries. DELIVERY_DECLINES_EXHAUSTED: the customer declined the D-1 window twice.',
  })
  reason!: DeliveryPickupFallbackReason;
}

export class PendingOrderPaymentDto {
  @ApiProperty()
  transactionId!: string;

  @ApiPropertyOptional()
  expiresAt?: string;
}

export class OrderNextPaymentDto {
  @ApiProperty({ example: 'MILESTONE_P2' })
  stage!: string;

  @ApiProperty()
  amountDue!: number;

  @ApiProperty()
  paidAmount!: number;

  @ApiProperty()
  orderTotal!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty()
  canPay!: boolean;

  @ApiPropertyOptional()
  expiresAt?: string;

  @ApiPropertyOptional({ type: PendingOrderPaymentDto })
  pendingAttempt?: PendingOrderPaymentDto;
}

export class OrderProductionWaitDto {
  @ApiProperty({
    enum: ['WAITING_LOCK', 'RETRYING', 'NEEDS_STORE_ACTION'],
    description:
      'WAITING_LOCK: production is being scheduled. RETRYING: the system retries automatically. NEEDS_STORE_ACTION: the store has to act; nothing for the customer to do.',
  })
  state!: 'WAITING_LOCK' | 'RETRYING' | 'NEEDS_STORE_ACTION';

  @ApiProperty({
    enum: [
      'PRODUCTION_SCHEDULING',
      'AWAITING_MATERIALS',
      'SYSTEM_RETRY',
      'STORE_REVIEW',
    ],
    description: 'Customer-safe reason code (no stock details)',
  })
  reasonCode!:
    | 'PRODUCTION_SCHEDULING'
    | 'AWAITING_MATERIALS'
    | 'SYSTEM_RETRY'
    | 'STORE_REVIEW';
}

export class CreateOrderResponseDto {
  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  orderId!: string;

  @ApiProperty({ example: 'ORD-1731580000000-ABCD' })
  orderNo!: string;

  @ApiProperty({
    example: 'AWAITING_P1',
    description:
      'AWAITING_P1 (FP/SW, or an All-NONE order confirmed at checkout: pay nextPayment DEPOSIT_P1), or PENDING_FINAL_QUOTE (All-NONE waiting for a Manager Final Quote).',
  })
  status!: string;

  @ApiProperty({ example: 'N/A' })
  sourcePlanMode!: string;

  @ApiProperty({ example: 1 })
  itemsCount!: number;

  @ApiProperty({
    example: 12500000,
    description:
      'Order total (VND); for a confirmed All-NONE order it is the Final Quote total.',
  })
  totalAmount!: number;

  @ApiProperty({ example: 0 })
  depositAmount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  createdAt!: string;

  @ApiPropertyOptional({ description: 'Ring items of the new order.' })
  items?: Record<string, unknown>[];

  @ApiPropertyOptional({
    description:
      'Final Quote issued at checkout (All-NONE with confirmFinalQuote).',
  })
  finalQuoteId?: string;

  @ApiPropertyOptional({
    description: 'Final confirmation recorded at checkout.',
  })
  finalConfirmationId?: string;

  @ApiPropertyOptional({
    enum: ['CONFIRMED', 'PENDING_MANAGER'],
    description:
      'Present only when confirmFinalQuote applied. PENDING_MANAGER: the order waits for a Manager Final Quote.',
  })
  finalQuoteStatus?: string;

  @ApiPropertyOptional({
    description:
      'Why the order is PENDING_MANAGER: CERTIFIED_STONE_UNAVAILABLE, PRICE_UNAVAILABLE, STOCK_UNAVAILABLE, or FINAL_QUOTE_PENDING (replay of a request that already fell back).',
  })
  finalQuoteReason?: string;

  @ApiPropertyOptional({
    type: () => OrderNextPaymentDto,
    description:
      'All-NONE confirmed at checkout: the P1 step (stage DEPOSIT_P1, 30% of the Final Quote, expiresAt = confirmation + 24 hours). Absent for other orders; GET /orders/{orderId} returns the same structure.',
  })
  nextPayment?: OrderNextPaymentDto;
}

export class AdminOrderSummaryDto {
  @ApiPropertyOptional({ type: DeliveryFollowUpDto })
  deliveryFollowUp?: DeliveryFollowUpDto;
  @ApiPropertyOptional({ type: PickupFollowUpDto })
  pickupFollowUp?: PickupFollowUpDto;
  @ApiPropertyOptional({ type: OrderCancellationSummaryDto })
  cancellationRequest?: OrderCancellationSummaryDto;
  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'ORD-1731580000000-ABCD' })
  orderNo!: string;

  @ApiProperty({ example: 'AWAITING_P1' })
  status!: string;

  @ApiProperty({ example: 'N/A' })
  sourcePlanMode!: string;

  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  ownerCustomerIdentityId!: string;

  @ApiPropertyOptional({ example: 'Nguyen Van A' })
  recipientName?: string;

  @ApiPropertyOptional({ example: '0901234567' })
  recipientPhone?: string;

  @ApiPropertyOptional({ example: 'customer@example.com' })
  recipientEmail?: string;

  @ApiProperty({ example: 1 })
  itemsCount!: number;

  @ApiProperty({ example: 15500000 })
  totalAmount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  updatedAt!: string;

  @ApiPropertyOptional({
    enum: ADMIN_ORDER_ATTENTION_REASONS,
    description:
      'order-list-actions: why the order needs the store (orders.payment_attention_reason)',
  })
  attentionReason?: string;

  @ApiPropertyOptional({
    description:
      'order-list-actions: succeeded payments minus succeeded refunds (VND)',
  })
  paidAmount?: number;

  @ApiPropertyOptional({
    description:
      'order-list-actions: max(current quote total - paidAmount, 0); 0 once cancelled',
  })
  dueAmount?: number;

  @ApiPropertyOptional({
    enum: ADMIN_ORDER_NEXT_ACTIONS,
    description:
      "order-list-actions: the Manager's next action, in queue priority. DECIDE_CANCELLATION > CONFIRM_REFUND > RESOLVE_PRODUCTION > RECONCILE_PAYMENT > CREATE_FINAL_QUOTE; CALL_DELIVERY_DATE when a delivery date follow-up is pending; otherwise NONE_WAITING_CUSTOMER, NONE_IN_PRODUCTION or NONE.",
  })
  nextAction?: string;

  @ApiPropertyOptional({
    type: AdminOrderDeadlineDto,
    description:
      'order-list-actions: nearest deadline Commerce knows; absent when none',
  })
  nextDeadline?: AdminOrderDeadlineDto;
}

export class AdminCustomerInfoDto {
  @ApiProperty({ example: 'c1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  customerIdentityId!: string;

  @ApiPropertyOptional({ example: 'guest@example.com' })
  guestEmail?: string;

  @ApiPropertyOptional({ example: '0901234567' })
  guestPhone?: string;

  @ApiPropertyOptional({ example: '2026-11-14T10:00:00.000Z' })
  guestEmailVerifiedAt?: string;
}

export class AdminOrderDetailsResponseDto {
  @ApiPropertyOptional({ type: DeliveryFollowUpDto })
  deliveryFollowUp?: DeliveryFollowUpDto;
  @ApiPropertyOptional({ type: PickupFollowUpDto })
  pickupFollowUp?: PickupFollowUpDto;
  @ApiPropertyOptional({ type: OrderCancellationSummaryDto })
  cancellationRequest?: OrderCancellationSummaryDto;
  @ApiPropertyOptional({
    enum: ['CERTIFIED_GEMSTONE_RESERVATION_REQUIRED', 'STOCK_UNAVAILABLE'],
    description:
      'P1 is fully paid and staff must resolve the certified gemstone reservation.',
  })
  attentionReason?: OrderPaymentAttentionReason;

  @ApiProperty({ example: 'd1a2b3c4-d5e6-7f8a-9b0c-1d2e3f4a5b6c' })
  id!: string;

  @ApiProperty({ example: 'ORD-1731580000000-ABCD' })
  orderNo!: string;

  @ApiProperty({ example: 'AWAITING_P1' })
  status!: string;

  @ApiProperty({ example: 'N/A' })
  sourcePlanMode!: string;

  @ApiPropertyOptional({ example: 'DELIVERY' })
  fulfillmentMode?: string;

  @ApiProperty({
    type: FulfillmentModeChangeDto,
    nullable: true,
    description:
      'Set once a home delivery was switched to Store pickup after the delivery attempt or decline limit; null otherwise. fulfillmentMode then reads PICKUP.',
  })
  fulfillmentModeChange!: FulfillmentModeChangeDto | null;

  @ApiProperty({ type: AdminCustomerInfoDto })
  customer!: AdminCustomerInfoDto;

  @ApiPropertyOptional({ example: 'Nguyen Van A' })
  recipientName?: string;

  @ApiPropertyOptional({ example: '0901234567' })
  recipientPhone?: string;

  @ApiPropertyOptional({ example: 'customer@example.com' })
  recipientEmail?: string;

  @ApiPropertyOptional({
    example: '{"street":"123 Le Loi","city":"Ho Chi Minh"}',
  })
  deliveryAddressJson?: string;

  @ApiPropertyOptional({ example: '{"privacyNoticeAcknowledged":true}' })
  preP1EvidenceJson?: string;

  @ApiPropertyOptional({ example: null })
  cancelledAt?: string;

  @ApiPropertyOptional({ example: null })
  cancellationReason?: string;

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  updatedAt!: string;
}

export class OrderDetailsResponseDto extends PickType(
  AdminOrderDetailsResponseDto,
  [
    'id',
    'orderNo',
    'status',
    'sourcePlanMode',
    'fulfillmentMode',
    'fulfillmentModeChange',
    'recipientName',
    'recipientPhone',
    'recipientEmail',
    'deliveryAddressJson',
    'cancellationRequest',
    'createdAt',
    'updatedAt',
  ] as const,
) {
  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  currentQuote?: Record<string, unknown>;

  @ApiProperty({ type: 'array', items: { type: 'object' } })
  items!: Record<string, unknown>[];

  @ApiPropertyOptional({ type: OrderNextPaymentDto })
  nextPayment?: OrderNextPaymentDto;

  @ApiPropertyOptional({
    type: OrderProductionWaitDto,
    description:
      'Present only while the order is paid enough for its Production Lock (All-NONE P1, FP/SW P2) and the lock is not created yet.',
  })
  productionWait?: OrderProductionWaitDto;
}
