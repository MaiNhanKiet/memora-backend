import { ApiProperty } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';
import {
  ADMIN_PAYMENT_STAGES,
  ADMIN_PAYMENT_SUMMARY_GROUPS,
  ADMIN_PAYMENT_SUMMARY_MAX_DAYS,
  type AdminPaymentSummaryGroup,
} from '@app/contracts';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** receipts-summary: GET /admin/payments/summary query. */
export class AdminPaymentSummaryQueryDto {
  @ApiProperty({
    example: '2026-12-01',
    description: 'First day, inclusive, as a Vietnam (Asia/Ho_Chi_Minh) date',
  })
  @Matches(DATE)
  from!: string;

  @ApiProperty({
    example: '2026-12-31',
    description: `Last day, inclusive, as a Vietnam date. At most ${ADMIN_PAYMENT_SUMMARY_MAX_DAYS} days from "from".`,
  })
  @Matches(DATE)
  to!: string;

  @ApiProperty({
    enum: ADMIN_PAYMENT_SUMMARY_GROUPS,
    description:
      'Bucket size. week = ISO week (Monday to Sunday); month = calendar month. The first and last buckets are clipped to from / to.',
  })
  @IsIn(ADMIN_PAYMENT_SUMMARY_GROUPS)
  groupBy!: AdminPaymentSummaryGroup;
}

export class AdminPaymentStageAmountDto {
  @ApiProperty({ enum: ADMIN_PAYMENT_STAGES })
  stage!: string;

  @ApiProperty({ example: 0 })
  amount!: number;
}

export class AdminPaymentSummaryTotalsDto {
  @ApiProperty({ description: 'Sum of SUCCEEDED PAYMENT transactions' })
  received!: number;

  @ApiProperty({ description: 'Sum of SUCCEEDED REFUND transactions' })
  refunded!: number;

  @ApiProperty({ description: 'received - refunded' })
  net!: number;

  @ApiProperty({ description: 'SUCCEEDED payments and refunds counted' })
  transactions!: number;

  @ApiProperty({
    type: [AdminPaymentStageAmountDto],
    description:
      'received by payment stage; every stage is listed (0 when none)',
  })
  byStage!: AdminPaymentStageAmountDto[];

  @ApiProperty({
    description:
      'received of after-sales claim payments (already included in received)',
  })
  afterSales!: number;
}

export class AdminPaymentSummaryBucketDto {
  @ApiProperty({ example: '2026-12-01' })
  start!: string;

  @ApiProperty({ example: '2026-12-07' })
  end!: string;

  @ApiProperty()
  received!: number;

  @ApiProperty()
  refunded!: number;

  @ApiProperty()
  net!: number;

  @ApiProperty()
  transactions!: number;
}

export class AdminPaymentSummaryDto {
  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: '2026-12-01' })
  from!: string;

  @ApiProperty({ example: '2026-12-31' })
  to!: string;

  @ApiProperty({ enum: ADMIN_PAYMENT_SUMMARY_GROUPS })
  groupBy!: string;

  @ApiProperty({ type: AdminPaymentSummaryTotalsDto })
  totals!: AdminPaymentSummaryTotalsDto;

  @ApiProperty({
    type: [AdminPaymentSummaryBucketDto],
    description: 'Every bucket of the range in order, empty ones with 0',
  })
  buckets!: AdminPaymentSummaryBucketDto[];
}
