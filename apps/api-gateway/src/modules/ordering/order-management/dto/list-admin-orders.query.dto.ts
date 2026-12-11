import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  ADMIN_ORDER_ATTENTION_REASONS,
  ADMIN_ORDER_NEEDS_ACTIONS,
  ADMIN_ORDER_STAGE_CODES,
} from '@app/contracts';

export class ListAdminOrdersQueryDto {
  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: 'Filter orders awaiting a delivery date follow-up call',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  deliveryContactRequired?: 'true' | 'false';

  @ApiPropertyOptional({
    enum: [...ADMIN_ORDER_NEEDS_ACTIONS, 'CALL_DELIVERY_DATE'],
    description:
      'order-list-actions: one Manager work queue. DECIDE_CANCELLATION: cancellation request REQUESTED or PROCESSING. CONFIRM_REFUND: cancellation request REFUND_PENDING and an order refund (not a claim refund) still PENDING with bank transfer evidence recorded, waiting for POST /admin/payments/{id}/confirm-settlement (a refund without evidence is not listed; the confirm call still refuses the Manager who uploaded the evidence). RESOLVE_PRODUCTION: attention STOCK_UNAVAILABLE / PRODUCTION_LOCK_RETRY_EXHAUSTED / CERTIFIED_GEMSTONE_RESERVATION_REQUIRED. RECONCILE_PAYMENT: attention P1_PAID_LATE / P1_RECONCILIATION_REQUIRED. CREATE_FINAL_QUOTE: status PENDING_FINAL_QUOTE. CALL_DELIVERY_DATE: same as deliveryContactRequired=true. Counts: GET /admin/orders/action-counts.',
  })
  @IsOptional()
  @IsIn([...ADMIN_ORDER_NEEDS_ACTIONS, 'CALL_DELIVERY_DATE'])
  needsAction?: string;

  @ApiPropertyOptional({
    enum: ADMIN_ORDER_ATTENTION_REASONS,
    description: 'order-list-actions: only orders with this attention reason',
  })
  @IsOptional()
  @IsIn(ADMIN_ORDER_ATTENTION_REASONS)
  attention?: string;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description:
      'order-list-actions: true = only orders with a cancellation request REQUESTED (waiting for the Manager)',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  cancellationRequested?: 'true' | 'false';

  @ApiPropertyOptional({
    enum: ['createdAt', 'urgency'],
    default: 'createdAt',
    description:
      'createdAt: newest first (default). urgency: work queue priority (as nextAction), then oldest first.',
  })
  @IsOptional()
  @IsIn(['createdAt', 'urgency'])
  sort?: string;

  @ApiPropertyOptional({
    enum: ADMIN_ORDER_STAGE_CODES,
    description:
      'order-stage-filter: order stage (BE owns the mapping). DEPOSIT_DESIGN = AWAITING_P1, DESIGN_IN_PROGRESS. QUOTE_PAYMENT = PENDING_FINAL_QUOTE, AWAITING_FINAL_CONFIRMATION, AWAITING_P2. PRODUCTION = PRODUCTION_AUTHORIZED, IN_PRODUCTION. HANDOVER = READY_FOR_HANDOVER. CLOSED = COMPLETED, DELIVERED (legacy), CANCELLED, EXPIRED_UNPAID. Combines with every other filter by AND; a status outside the stage gives an empty list. Counts: GET /admin/orders/stage-counts.',
  })
  @IsOptional()
  @IsIn(ADMIN_ORDER_STAGE_CODES)
  stage?: string;
  @ApiPropertyOptional({
    description: 'Page index (1-based)',
    example: 1,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    description: 'Page item count limit',
    example: 20,
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Filter by order status',
    example: 'AWAITING_P1',
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({
    description: 'Search by order number or recipient info',
    example: 'ORD-173158',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter orders created on or after this ISO date',
    example: '2026-11-01T00:00:00Z',
  })
  @IsOptional()
  @IsString()
  dateFrom?: string;

  @ApiPropertyOptional({
    description: 'Filter orders created on or before this ISO date',
    example: '2026-11-30T23:59:59Z',
  })
  @IsOptional()
  @IsString()
  dateTo?: string;
}
