import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  QUOTE_STAGES,
  QUOTE_STATUSES,
  type QuoteStage,
  type QuoteStatus,
} from '@app/contracts';
import {
  CatalogFileDto,
  CatalogIssueDto,
} from '../../../catalog/shared/dto/catalog.response.dto';
import { PriceEstimateLineDto } from '../../../pricing/estimates/dto/price-estimate.dto';
import {
  CustomRingEstimateDto,
  DesignDto,
  DesignRingDto,
} from '../../designs/dto/designs.response.dto';

export class QuotedDesignDto extends OmitType(DesignDto, [
  'designId',
  'designType',
  'status',
  'quantity',
  'glb',
  'issues',
  'createdAt',
  'updatedAt',
]) {
  @ApiProperty({
    type: CatalogFileDto,
    nullable: true,
    description:
      'The blank made by AI. The customer opens it with `GET /assets/:assetId/url`. Staff get a `url` for ten minutes, only with `GET /admin/quote-requests/:requestId`.',
  })
  glb!: CatalogFileDto | null;
}

export class QuoteDto {
  @ApiProperty({ format: 'uuid' })
  quoteId!: string;

  @ApiProperty({ example: 'BG7K2M9P' })
  quoteCode!: string;

  @ApiProperty({
    enum: QUOTE_STATUSES,
    description:
      'SENT: waits for the customer. EXPIRED: after `validUntil`. CANCELLED: the customer chose another version.',
  })
  status!: QuoteStatus;

  @ApiProperty({ example: 2170000, description: 'One ring' })
  priceVnd!: number;

  @ApiProperty({ type: [PriceEstimateLineDto] })
  lines!: PriceEstimateLineDto[];

  @ApiProperty({ type: String, nullable: true })
  managerNote!: string | null;

  @ApiProperty({ format: 'date', example: '2027-01-15' })
  expectedCompletionDate!: string;

  @ApiProperty({
    format: 'date-time',
    description: '23:59:59 in Vietnam on the last day',
  })
  validUntil!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  respondedAt!: string | null;
}

export class ApprovedMeasuresDto {
  @ApiProperty({ example: 4 })
  bandWidthMm!: number;

  @ApiProperty({ example: 2 })
  bandThicknessMm!: number;

  @ApiProperty({ type: Number, nullable: true, example: 10 })
  faceWidthMm!: number | null;
}

export class QuoteVersionDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ format: 'uuid' })
  designId!: string;

  @ApiProperty({ example: 2, description: 'The place among the requests' })
  versionNo!: number;

  @ApiProperty({
    enum: QUOTE_STAGES,
    description:
      'WAITING_REVIEW: a Jeweler looks at it. WAITING_PRICE: a Manager makes the price, also a new one after the last of `quotes` expired. QUOTED: see `quotes`.',
  })
  stage!: QuoteStage;

  @ApiProperty({
    type: QuotedDesignDto,
    description: 'The design as it was sent; later changes do not touch it',
  })
  design!: QuotedDesignDto;

  @ApiProperty({
    type: CustomRingEstimateDto,
    nullable: true,
    description: 'What was estimated when it was sent',
  })
  estimate!: CustomRingEstimateDto | null;

  @ApiProperty({ type: String, nullable: true })
  customerNote!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Only for NEEDS_CHANGES and REJECTED',
  })
  reviewNote!: string | null;

  @ApiProperty({ type: [QuoteDto], description: 'Newest first' })
  quotes!: QuoteDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Only for WAITING_REVIEW and WAITING_PRICE: the store means to answer until then (setting `quote_response_days`, working days). Not a promise: past it the request stays open. Else null.',
  })
  respondBy!: string | null;

  @ApiProperty({
    type: ApprovedMeasuresDto,
    nullable: true,
    description:
      'Only for QUOTED: the measures the Jeweler approved, which the newest quote is for. Show them before the customer accepts: they may differ from `design.changes` and from the 3D picture. Else null.',
  })
  approvedMeasures!: ApprovedMeasuresDto | null;
}

export class QuotePersonDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Trần Thị B' })
  fullName!: string;
}

export class TechnicalSpecDto {
  @ApiProperty({ example: 6 })
  weightG!: number;

  @ApiProperty({ example: 3 })
  bandWidthMm!: number;

  @ApiProperty({ example: 2 })
  bandThicknessMm!: number;

  @ApiProperty({ type: Number, nullable: true, example: 10 })
  faceWidthMm!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5,
    description:
      'Days the Jeweler needs, without waiting for a workshop. Null in an older review.',
  })
  craftDays!: number | null;
}

export class ApprovedBlankDto {
  @ApiProperty({ format: 'uuid' })
  ringVariantId!: string;

  @ApiProperty({ type: DesignRingDto, nullable: true })
  ring!: DesignRingDto | null;
}

export class WorkshopQuoteDto {
  @ApiProperty({ example: 'Xưởng B' })
  supplierName!: string;

  @ApiProperty({ example: 900000 })
  blankCostVnd!: number;

  @ApiProperty({ example: 7 })
  leadTimeDays!: number;
}

export class AdminQuoteDto extends QuoteDto {
  @ApiProperty({ type: WorkshopQuoteDto, nullable: true })
  workshopQuote!: WorkshopQuoteDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Why the customer rejected it, or why it was cancelled. With EXPIRED: the customer asked for a new price.',
  })
  reason!: string | null;

  @ApiProperty({
    type: QuotePersonDto,
    description: 'With `isAutomatic`: who made the quote before it',
  })
  createdBy!: QuotePersonDto;

  @ApiProperty({
    example: false,
    description:
      'The system made it when the customer asked for a new price after the last one expired',
  })
  isAutomatic!: boolean;
}

export class QuoteRenewalDto {
  @ApiProperty({ example: 500000, description: 'Of the last quote' })
  laborVnd!: number;

  @ApiProperty({
    example: '2027-01-25',
    format: 'date',
    description:
      'As many days from today as the last quote had from the day it was sent',
  })
  expectedCompletionDate!: string;
}

export class AdminQuoteRequestDto {
  @ApiProperty({ format: 'uuid' })
  requestId!: string;

  @ApiProperty({ format: 'uuid' })
  designId!: string;

  @ApiProperty({ example: 2 })
  versionNo!: number;

  @ApiProperty({ enum: QUOTE_STAGES })
  stage!: QuoteStage;

  @ApiProperty({ type: QuotePersonDto })
  customer!: QuotePersonDto;

  @ApiProperty({
    type: QuotedDesignDto,
    description: 'As it was sent. Which recording it uses is never told.',
  })
  design!: QuotedDesignDto;

  @ApiProperty({
    example: 1,
    description: 'Rings the customer wants, as the design says now',
  })
  quantity!: number;

  @ApiProperty({ type: String, nullable: true })
  customerNote!: string | null;

  @ApiProperty({
    type: TechnicalSpecDto,
    nullable: true,
    description:
      'Of a returned request: the numbers of the last review, to be corrected',
  })
  technicalSpec!: TechnicalSpecDto | null;

  @ApiProperty({
    type: ApprovedBlankDto,
    nullable: true,
    description: 'Null for WAITING_PRICE: a workshop makes the blank',
  })
  approvedBlank!: ApprovedBlankDto | null;

  @ApiProperty({ type: String, nullable: true })
  reviewNote!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Why a Manager sent it back',
  })
  returnReason!: string | null;

  @ApiProperty({ type: QuotePersonDto, nullable: true })
  reviewedBy!: QuotePersonDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'Only while the customer waits for the store: late once this is past. The waiting ones are listed first, the earliest first. Else null.',
  })
  respondBy!: string | null;

  @ApiPropertyOptional({
    type: CustomRingEstimateDto,
    nullable: true,
    description:
      'What the customer was told. Only with `quote.approve`; else the field is absent.',
  })
  estimate?: CustomRingEstimateDto | null;

  @ApiPropertyOptional({
    type: [AdminQuoteDto],
    description:
      'Newest first. Only with `quote.approve`; else the field is absent.',
  })
  quotes?: AdminQuoteDto[];

  @ApiPropertyOptional({
    example: 3,
    description:
      'Days a quote is valid when `validDays` is not sent. Only for one request and with `quote.approve`; else the field is absent.',
  })
  defaultValidDays?: number;

  @ApiPropertyOptional({
    type: QuoteRenewalDto,
    nullable: true,
    description:
      'The last quote expired and the customer waits for a new one: fill the form with this and with `workshopQuote` of the first of `quotes`. Null: not so. Only with `quote.approve`; else the field is absent.',
  })
  renewal?: QuoteRenewalDto | null;
}

export class QuotePreviewDto {
  @ApiProperty({ type: [PriceEstimateLineDto], description: 'Of one ring' })
  lines!: PriceEstimateLineDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 2170000,
    description: 'Null: a part has no price, see `issues`',
  })
  totalVnd!: number | null;

  @ApiProperty({
    type: [CatalogIssueDto],
    description:
      'Why the quote cannot be sent now: a missing price, `TOTAL_OUT_OF_RANGE`, `VARIANT_OUT_OF_STOCK`, `GEMSTONE_OUT_OF_STOCK`',
  })
  issues!: CatalogIssueDto[];

  @ApiProperty({ format: 'date-time' })
  validUntil!: string;

  @ApiProperty({ format: 'date-time' })
  pricedAt!: string;
}
