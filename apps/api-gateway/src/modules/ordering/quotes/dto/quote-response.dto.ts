import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class QuoteMaintenancePlanDto {
  @ApiProperty({ example: 'POLISHING_3Y' })
  planCode!: string;

  @ApiProperty({ example: 'POLISHING_3Y_V1' })
  policyVersion!: string;

  @ApiProperty({ type: [String], example: ['STANDARD_CLEANING'] })
  coveredServices!: string[];

  @ApiProperty({ type: [String], example: ['RESIZE'] })
  excludedServices!: string[];

  @ApiProperty({ example: 2 })
  maxCompletedBenefits!: number;

  @ApiProperty({ example: 12 })
  periodMonths!: number;

  @ApiPropertyOptional({ example: 36 })
  durationMonths?: number;
}

export class QuoteLineGemstoneDto {
  @ApiPropertyOptional({
    example: 1,
    description:
      'Slot of the stone when the line covers exactly one identifiable slot. Missing when the slot cannot be told apart (older quotes with the same option in several slots) or when `slotNumbers` lists several slots.',
  })
  slotNumber?: number;

  @ApiProperty({ format: 'uuid' })
  gemstoneOptionId!: string;

  @ApiProperty({ example: 'Round Diamond 3.0 mm' })
  optionName!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Exact certified stone chosen for this line.',
  })
  certifiedGemstoneId?: string;

  @ApiPropertyOptional({ example: 'GIA-2141438171' })
  certificateNumber?: string;

  @ApiPropertyOptional({
    type: [Number],
    description:
      'Slots covered when one line has quantity > 1 (then `slotNumber` is missing). Empty otherwise.',
  })
  slotNumbers?: number[];
}

export class QuoteLineItemDto {
  @ApiProperty({ example: 'item-uuid' })
  id!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Ring Item this line belongs to. Missing on order-level lines.',
  })
  ringItemId?: string;

  @ApiProperty({ example: 'RING_BLANK' })
  componentType!: string;

  @ApiPropertyOptional({ example: '18K Gold Setting' })
  description?: string;

  @ApiProperty({ example: 1 })
  quantity!: number;

  @ApiProperty({ example: 12000000 })
  unitAmount!: number;

  @ApiProperty({ example: 12000000 })
  lineAmount!: number;

  @ApiProperty({ example: 'CATALOG_BASE' })
  priceSourceType!: string;

  @ApiPropertyOptional({ type: QuoteMaintenancePlanDto })
  maintenancePlan?: QuoteMaintenancePlanDto;

  @ApiPropertyOptional({
    type: QuoteLineGemstoneDto,
    description:
      'GEMSTONE lines only: which stone (option, slot, certified stone) the line prices. Quotes created before this field are derived from the ring item version the quote was built on.',
  })
  gemstone?: QuoteLineGemstoneDto;
}

export class FullQuoteDetailDto {
  @ApiProperty({ example: 'quo-uuid' })
  id!: string;

  @ApiProperty({ example: 'QUO-1731580000000-ABCD' })
  quoteNo!: string;

  @ApiProperty({ example: 'PROVISIONAL' })
  quoteType!: string;

  @ApiProperty({ example: 1 })
  versionNo!: number;

  @ApiProperty({ example: 'ISSUED' })
  status!: string;

  @ApiProperty({ example: 15500000 })
  subtotalAmount!: number;

  @ApiProperty({ example: 0 })
  deliveryAmount!: number;

  @ApiProperty({ example: 0 })
  adjustmentAmount!: number;

  @ApiProperty({ example: 15500000 })
  totalAmount!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ type: [QuoteLineItemDto] })
  items!: QuoteLineItemDto[];

  @ApiProperty({ example: '2026-11-14T10:00:00.000Z' })
  createdAt!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'Informational for a Final Quote: it does not expire by date (MF02-BR06), confirmation is not blocked after this time.',
  })
  validUntil?: string;

  @ApiPropertyOptional({
    description:
      'Why the customer rejected this Final Quote. Only when status is REJECTED.',
  })
  rejectionReason?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  rejectedAt?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  rejectedByCustomerIdentityId?: string;

  @ApiPropertyOptional({
    description:
      'Content fingerprint of the quote (amounts, validity, price lines). Send it back as expectedRevision when updating or publishing a DRAFT final quote.',
    example: '3f9a1c7e5b2d4a60',
  })
  revision?: string;
}

export class ListOrderQuotesResponseDto {
  @ApiProperty({ example: 'ord-uuid' })
  orderId!: string;

  @ApiProperty({ type: [FullQuoteDetailDto] })
  quotes!: FullQuoteDetailDto[];
}
